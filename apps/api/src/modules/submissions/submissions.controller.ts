import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  AI_SCORE_DISCLAIMER,
  CreateSpeakingSubmissionSchema,
  CreateWritingSubmissionSchema,
  MAX_AUDIO_UPLOAD_BYTES,
  PresignAudioUploadSchema,
  calculateCriteriaBand,
} from '@goprep/shared';
import { randomUUID } from 'node:crypto';
import {
  CurrentUser,
  JwtAuthGuard,
  RateLimitGuard,
  type AuthUserPayload,
} from '../../common/auth.guard.js';
import type { RequestWithContext } from '../../common/observability.js';
import { PrismaService } from '../../common/prisma.service.js';
import { QueueService } from '../../common/queue.service.js';
import { StorageService } from '../../common/storage.service.js';
import { ActivityService } from '../progress/activity.service.js';
import { QuotasService } from '../quotas/quotas.service.js';

@ApiTags('submissions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RateLimitGuard)
@Controller('submissions')
export class SubmissionsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly quotas: QuotasService,
    private readonly queue: QueueService,
    private readonly storage: StorageService,
    private readonly activity: ActivityService,
  ) {}

  @Post('writing')
  @HttpCode(HttpStatus.ACCEPTED)
  async submitWriting(
    @CurrentUser() user: AuthUserPayload,
    @Body() body: unknown,
    @Req() req: RequestWithContext,
  ) {
    const parsed = CreateWritingSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }

    await this.quotas.assertAndConsume(user.userId, 'WRITING_CHECK');

    const wordCount = parsed.data.essayText.trim().split(/\s+/).filter(Boolean).length;

    return this.refundQuotaOnFailure(user.userId, 'WRITING_CHECK', async () => {
      const submission = await this.prisma.client.submission.create({
        data: {
          userId: user.userId,
          testId: parsed.data.testId,
          type: parsed.data.taskType,
          testType: parsed.data.testType,
          status: 'QUEUED',
          promptText: parsed.data.promptText,
          contentText: parsed.data.essayText,
          wordCount,
          durationSeconds: parsed.data.durationSeconds,
          feedbackLanguage: parsed.data.feedbackLanguage,
        },
      });

      const jobId = await this.queue.enqueueSubmission({
        kind: 'WRITING',
        submissionId: submission.id,
        userId: user.userId,
        requestId: req.requestId,
      });

      await this.prisma.client.submission
        .update({ where: { id: submission.id }, data: { jobId } })
        .catch(() => undefined);

      await this.activity.record(user.userId, 'WRITING');

      return {
        submissionId: submission.id,
        status: submission.status,
        jobId,
        disclaimer: AI_SCORE_DISCLAIMER,
      };
    });
  }

  @Post('speaking/presign')
  async presignSpeakingAudio(@CurrentUser() user: AuthUserPayload, @Body() body: unknown) {
    const parsed = PresignAudioUploadSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }

    const ext = parsed.data.mimeType.includes('ogg')
      ? 'ogg'
      : parsed.data.mimeType.includes('mpeg') || parsed.data.mimeType.includes('mp3')
        ? 'mp3'
        : parsed.data.mimeType.includes('mp4')
          ? 'mp4'
          : 'webm';

    const objectKey = `speaking/${user.userId}/${randomUUID()}.${ext}`;
    return this.storage.createPresignedUploadUrl({
      objectKey,
      mimeType: parsed.data.mimeType,
      contentLength: parsed.data.fileSizeBytes,
      expiresInSeconds: 600,
    });
  }

  @Post('speaking')
  @HttpCode(HttpStatus.ACCEPTED)
  async submitSpeaking(
    @CurrentUser() user: AuthUserPayload,
    @Body() body: unknown,
    @Req() req: RequestWithContext,
  ) {
    const parsed = CreateSpeakingSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    if (!parsed.data.audioObjectKey.startsWith(`speaking/${user.userId}/`)) {
      throw new BadRequestException('Invalid audio object key ownership');
    }

    const uploaded = await this.storage.headObject(parsed.data.audioObjectKey);
    if (!uploaded || uploaded.contentLength === 0) {
      throw new BadRequestException('Audio upload not found. Please upload the recording again.');
    }
    if (uploaded.contentLength > MAX_AUDIO_UPLOAD_BYTES) {
      throw new BadRequestException('Audio recording is too large');
    }

    await this.quotas.assertAndConsume(user.userId, 'SPEAKING_MOCK');

    return this.refundQuotaOnFailure(user.userId, 'SPEAKING_MOCK', async () => {
      const audioAsset = await this.prisma.client.audioAsset.create({
        data: {
          userId: user.userId,
          objectKey: parsed.data.audioObjectKey,
          mimeType: parsed.data.audioMimeType,
          fileSizeBytes: uploaded.contentLength,
          durationSeconds: parsed.data.durationSeconds,
        },
      });

      const submission = await this.prisma.client.submission.create({
        data: {
          userId: user.userId,
          testId: parsed.data.testId,
          type: 'SPEAKING',
          groupId: parsed.data.groupId,
          partLabel: parsed.data.partLabel ?? parsed.data.part,
          status: 'QUEUED',
          promptText: parsed.data.questionPrompt,
          durationSeconds: parsed.data.durationSeconds,
          feedbackLanguage: parsed.data.feedbackLanguage,
          audioAssetId: audioAsset.id,
        },
      });

      const jobId = await this.queue.enqueueSubmission({
        kind: 'SPEAKING',
        submissionId: submission.id,
        userId: user.userId,
        requestId: req.requestId,
      });

      await this.prisma.client.submission
        .update({ where: { id: submission.id }, data: { jobId } })
        .catch(() => undefined);

      await this.activity.record(user.userId, 'SPEAKING');

      return {
        submissionId: submission.id,
        groupId: submission.groupId,
        partLabel: submission.partLabel,
        status: submission.status,
        jobId,
        disclaimer: AI_SCORE_DISCLAIMER,
      };
    });
  }

  @Get('speaking-groups/:groupId')
  async getSpeakingGroup(
    @CurrentUser() user: AuthUserPayload,
    @Param('groupId') groupId: string,
  ) {
    const items = await this.prisma.client.submission.findMany({
      where: { userId: user.userId, groupId, type: 'SPEAKING' },
      include: { evaluation: true, audioAsset: true },
      orderBy: { createdAt: 'asc' },
    });
    if (items.length === 0) {
      throw new NotFoundException('Speaking mock group not found');
    }

    const doneEvaluations = items
      .map((s) => s.evaluation)
      .filter((e): e is NonNullable<typeof e> => Boolean(e));

    let combinedBand: number | null = null;
    if (doneEvaluations.length > 0) {
      const avgOf = (key: 'fluencyCoherence' | 'lexicalResource' | 'grammaticalRange' | 'pronunciation') => {
        const vals = doneEvaluations
          .map((ev) => (ev.criteria as Record<string, { band?: number }>)[key]?.band ?? 0)
          .filter((v) => v > 0);
        return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      };
      combinedBand = calculateCriteriaBand([
        avgOf('fluencyCoherence'),
        avgOf('lexicalResource'),
        avgOf('grammaticalRange'),
        avgOf('pronunciation'),
      ]);
    }

    return {
      groupId,
      combinedBand,
      items,
      disclaimer: AI_SCORE_DISCLAIMER,
    };
  }

  private async refundQuotaOnFailure<R>(
    userId: string,
    feature: 'WRITING_CHECK' | 'SPEAKING_MOCK',
    work: () => Promise<R>,
  ): Promise<R> {
    try {
      return await work();
    } catch (err) {
      await this.quotas.release(userId, feature).catch(() => undefined);
      throw err;
    }
  }

  @Get()
  async list(@CurrentUser() user: AuthUserPayload) {
    const items = await this.prisma.client.submission.findMany({
      where: { userId: user.userId },
      include: { evaluation: true },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return { items, disclaimer: AI_SCORE_DISCLAIMER };
  }

  @Get(':id')
  async getOne(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    const submission = await this.prisma.client.submission.findFirst({
      where: { id, userId: user.userId },
      include: { evaluation: true, audioAsset: true },
    });
    if (!submission) {
      throw new NotFoundException('Submission not found');
    }
    return { submission, disclaimer: AI_SCORE_DISCLAIMER };
  }

  /** Optional SSE status stream behind SSE_EVENTS=true (polling remains default). */
  @Get(':id/events')
  async streamEvents(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    if (process.env.SSE_EVENTS !== 'true') {
      res.status(HttpStatus.NOT_IMPLEMENTED).json({ message: 'SSE disabled; poll /submissions/:id' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const deadline = Date.now() + 90_000;
    const poll = setInterval(async () => {
      try {
        const sub = await this.prisma.client.submission.findFirst({
          where: { id, userId: user.userId },
          include: { evaluation: true },
        });
        if (!sub) {
          res.write(`event: error\ndata: ${JSON.stringify({ message: 'Not found' })}\n\n`);
          clearInterval(poll);
          res.end();
          return;
        }
        res.write(`data: ${JSON.stringify({ status: sub.status, submission: sub })}\n\n`);
        if (sub.status === 'DONE' || sub.status === 'FAILED' || Date.now() > deadline) {
          clearInterval(poll);
          res.end();
        }
      } catch {
        clearInterval(poll);
        res.end();
      }
    }, 2000);

    res.on('close', () => clearInterval(poll));
  }
}
