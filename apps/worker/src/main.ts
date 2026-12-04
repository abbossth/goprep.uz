import './load-env.js';
import { createServer } from 'node:http';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPrismaClient, PlatformKeyResolver } from '@goprep/db';
import {
  AiService,
  buildSpeakingExaminerSystemPrompt,
  buildWritingEvaluationInput,
  buildWritingExaminerSystemPrompt,
  calculateCriteriaBand,
  getUtcWeekKey,
  loadAiConfigFromEnv,
  MAX_AUDIO_UPLOAD_BYTES,
  SpeakingEvaluationSchema,
  WritingEvaluationSchema,
  type AppLocale,
} from '@goprep/shared';
import { UnrecoverableError, Worker, type Job } from 'bullmq';
import pino from 'pino';
import { failureState } from './retry.js';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: { service: 'goprep-worker' },
});

const prisma = createPrismaClient();
const keyResolver = new PlatformKeyResolver(prisma);
let aiForKey: { key: string; service: AiService } | null = null;

/** AiService on the current platform key (admin-set in Settings, else GEMINI_API_KEY). */
async function getAi(): Promise<AiService> {
  const { apiKey } = await keyResolver.geminiKey();
  if (aiForKey?.key !== apiKey) {
    aiForKey = { key: apiKey, service: new AiService({ ...loadAiConfigFromEnv(), apiKey }) };
  }
  return aiForKey.service;
}

const s3 = new S3Client({
  region: process.env.S3_REGION || 'us-east-1',
  endpoint: process.env.S3_ENDPOINT || 'http://localhost:9000',
  forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID || 'goprep',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || 'goprep_minio_secret',
  },
});

const BUCKET = process.env.S3_BUCKET || 'goprep-media';

interface SubmissionJobData {
  kind: 'WRITING' | 'SPEAKING';
  submissionId: string;
  userId: string;
  requestId?: string;
}

async function fetchAudioBase64(objectKey: string): Promise<string> {
  const res = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: objectKey }));
  if (!res.Body) {
    throw new Error(`Empty S3 body for ${objectKey}`);
  }
  // Never buffer an oversized object into memory (base64 roughly doubles it again).
  if (res.ContentLength === undefined || res.ContentLength > MAX_AUDIO_UPLOAD_BYTES) {
    res.Body.transformToWebStream()
      .cancel()
      .catch(() => undefined);
    throw new UnrecoverableError(
      `Audio object ${objectKey} is missing a size or exceeds ${MAX_AUDIO_UPLOAD_BYTES} bytes`,
    );
  }
  const bytes = await res.Body.transformToByteArray();
  return Buffer.from(bytes).toString('base64');
}

async function processSubmissionJob(job: Job<SubmissionJobData>): Promise<void> {
  const { submissionId, userId, requestId } = job.data;
  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: { audioAsset: true, test: true },
  });

  if (!submission) {
    throw new UnrecoverableError(`Submission ${submissionId} not found`);
  }

  await prisma.submission.update({
    where: { id: submissionId },
    data: { status: 'PROCESSING', errorMessage: null },
  });

  const feedbackLang = (submission.feedbackLanguage as AppLocale) || 'uz';

  try {
    if (submission.type === 'WRITING_T1' || submission.type === 'WRITING_T2') {
      const result = await (
        await getAi()
      ).generateStructured({
        feature: submission.type,
        modelTier: 'scoring',
        systemInstruction: buildWritingExaminerSystemPrompt(feedbackLang),
        input: buildWritingEvaluationInput({
          taskType: submission.type,
          testType: submission.testType ?? submission.test?.testType ?? 'ACADEMIC',
          promptText: submission.promptText,
          essayText: submission.contentText ?? '',
          wordCount: submission.wordCount ?? 0,
        }),
        schema: WritingEvaluationSchema,
        userId,
      });

      const computedOverall = calculateCriteriaBand([
        result.data.criteria.taskResponse.band,
        result.data.criteria.coherenceCohesion.band,
        result.data.criteria.lexicalResource.band,
        result.data.criteria.grammaticalRange.band,
      ]);

      await prisma.$transaction([
        prisma.evaluation.upsert({
          where: { submissionId },
          update: {
            criteria: result.data.criteria,
            overallBand: computedOverall,
            feedback: {
              summary: result.data.summary,
              summaryUz: result.data.summaryUz,
              inlineCorrections: result.data.inlineCorrections,
              improvedEssay: result.data.improvedEssay,
              bandBoostTips: result.data.bandBoostTips,
            },
            model: result.model,
            promptVersion: result.promptVersion,
          },
          create: {
            submissionId,
            criteria: result.data.criteria,
            overallBand: computedOverall,
            feedback: {
              summary: result.data.summary,
              summaryUz: result.data.summaryUz,
              inlineCorrections: result.data.inlineCorrections,
              improvedEssay: result.data.improvedEssay,
              bandBoostTips: result.data.bandBoostTips,
            },
            model: result.model,
            promptVersion: result.promptVersion,
          },
        }),
        prisma.aiUsage.create({
          data: {
            userId,
            ...result.usage,
          },
        }),
        prisma.submission.update({
          where: { id: submissionId },
          data: { status: 'DONE', errorMessage: null },
        }),
      ]);

      logger.info(
        { requestId, submissionId, band: computedOverall, model: result.model },
        'Writing evaluated',
      );
      return;
    }

    // SPEAKING evaluation: send audio directly from object storage to Gemini
    if (!submission.audioAsset) {
      throw new UnrecoverableError(`Speaking submission ${submissionId} missing audioAsset`);
    }

    const audioBase64 = await fetchAudioBase64(submission.audioAsset.objectKey);
    const result = await (
      await getAi()
    ).generateStructured({
      feature: 'SPEAKING',
      modelTier: 'scoring',
      requestId,
      systemInstruction: buildSpeakingExaminerSystemPrompt(feedbackLang),
      input: [
        {
          type: 'user_input',
          content: [
            {
              type: 'text',
              text: `IELTS Speaking Prompt:\n${submission.promptText}\nDuration: ${submission.durationSeconds}s`,
            },
            {
              type: 'audio',
              data: audioBase64,
              mime_type: submission.audioAsset.mimeType,
            },
          ],
        },
      ],
      schema: SpeakingEvaluationSchema,
      userId,
    });

    const computedOverall = calculateCriteriaBand([
      result.data.criteria.fluencyCoherence.band,
      result.data.criteria.lexicalResource.band,
      result.data.criteria.grammaticalRange.band,
      result.data.criteria.pronunciation.band,
    ]);

    await prisma.$transaction([
      prisma.evaluation.upsert({
        where: { submissionId },
        update: {
          criteria: result.data.criteria,
          overallBand: computedOverall,
          feedback: {
            transcript: result.data.transcript,
            fillerWordsCount: result.data.fillerWordsCount,
            fillerWordsDetected: result.data.fillerWordsDetected,
            speakingRateWpm: result.data.speakingRateWpm,
            transcriptIssues: result.data.transcriptIssues,
            summary: result.data.summary,
            tips: result.data.tips,
          },
          model: result.model,
          promptVersion: result.promptVersion,
        },
        create: {
          submissionId,
          criteria: result.data.criteria,
          overallBand: computedOverall,
          feedback: {
            transcript: result.data.transcript,
            fillerWordsCount: result.data.fillerWordsCount,
            fillerWordsDetected: result.data.fillerWordsDetected,
            speakingRateWpm: result.data.speakingRateWpm,
            transcriptIssues: result.data.transcriptIssues,
            summary: result.data.summary,
            tips: result.data.tips,
          },
          model: result.model,
          promptVersion: result.promptVersion,
        },
      }),
      prisma.aiUsage.create({
        data: {
          userId,
          ...result.usage,
          audioSeconds: submission.durationSeconds,
        },
      }),
      prisma.submission.update({
        where: { id: submissionId },
        data: { status: 'DONE', errorMessage: null },
      }),
    ]);

    logger.info(
      { requestId, submissionId, band: computedOverall, model: result.model },
      'Speaking evaluated',
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown worker error';
    const state = failureState({
      attemptsMade: job.attemptsMade,
      maxAttempts: job.opts.attempts,
      unrecoverable: err instanceof UnrecoverableError,
      message,
    });
    // Intermediate failures stay QUEUED so the UI keeps waiting for BullMQ's retry
    // instead of showing an error for a job that may still succeed.
    await prisma.submission.update({
      where: { id: submissionId },
      data: { status: state.status, errorMessage: state.errorMessage },
    });
    if (state.final) {
      await refundQuota(submission.userId, submission.type, submission.createdAt);
    }
    logger.error(
      {
        requestId,
        submissionId,
        err: message,
        attemptsMade: job.attemptsMade,
        final: state.final,
        sentryEnabled: Boolean(process.env.SENTRY_DSN),
      },
      'Submission evaluation failed',
    );
    throw err;
  }
}

/** The user should not lose a weekly check for an evaluation that never produced a result. */
async function refundQuota(userId: string, type: string, createdAt: Date): Promise<void> {
  const field = type === 'SPEAKING' ? 'speakingMocksUsed' : 'writingChecksUsed';
  try {
    await prisma.quota.updateMany({
      where: { userId, weekKey: getUtcWeekKey(createdAt), [field]: { gt: 0 } },
      data: { [field]: { decrement: 1 } },
    });
  } catch (refundErr) {
    logger.error({ userId, err: String(refundErr) }, 'Quota refund failed');
  }
}

const worker = new Worker<SubmissionJobData>(
  process.env.SUBMISSION_QUEUE_NAME || 'ai-submissions',
  processSubmissionJob,
  {
    connection: { url: process.env.REDIS_URL || 'redis://localhost:6379' },
    concurrency: Number(process.env.WORKER_CONCURRENCY || 5),
    // Seconds to block waiting for jobs when the queue is empty. Higher = fewer idle Redis
    // commands (matters on per-command-billed Redis such as Upstash); jobs still start instantly.
    drainDelay: Number(process.env.WORKER_DRAIN_DELAY_SECONDS || 5),
  },
);

worker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err: err.message }, 'BullMQ job failed');
});

const workerPort = Number(process.env.WORKER_PORT || 4001);
const healthServer = createServer((req, res) => {
  if (req.url === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', service: 'goprep-worker' }));
    return;
  }
  res.writeHead(404);
  res.end();
});

healthServer.listen(workerPort, '0.0.0.0', () => {
  logger.info({ workerPort }, 'GoPrep.uz worker listening');
});

async function shutdown() {
  await worker.close();
  healthServer.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
