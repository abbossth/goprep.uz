import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue, QueueEvents } from 'bullmq';

export const SUBMISSION_QUEUE_NAME = 'ai-submissions';

export interface WritingJobPayload {
  kind: 'WRITING';
  submissionId: string;
  userId: string;
}

export interface SpeakingJobPayload {
  kind: 'SPEAKING';
  submissionId: string;
  userId: string;
}

export type SubmissionJobPayload = WritingJobPayload | SpeakingJobPayload;

@Injectable()
export class QueueService implements OnModuleDestroy {
  public readonly submissionsQueue: Queue<SubmissionJobPayload>;
  /**
   * Live job events for the WebSocket gateway. Null when REALTIME_EVENTS=false (e.g. on
   * serverless platforms without WebSockets), which also avoids a permanently blocking
   * Redis stream reader; clients then rely on polling.
   */
  public readonly submissionEvents: QueueEvents | null;
  private readonly connection: { url: string };

  constructor() {
    this.connection = { url: process.env.REDIS_URL || 'redis://localhost:6379' };
    this.submissionsQueue = new Queue<SubmissionJobPayload>(SUBMISSION_QUEUE_NAME, {
      connection: this.connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
        removeOnComplete: 500,
        removeOnFail: false, // Retain failed jobs for admin dead-letter inspection
      },
    });
    this.submissionEvents =
      process.env.REALTIME_EVENTS === 'false'
        ? null
        : new QueueEvents(SUBMISSION_QUEUE_NAME, { connection: this.connection });
  }

  async enqueueSubmission(payload: SubmissionJobPayload): Promise<string> {
    const job = await this.submissionsQueue.add(
      payload.kind === 'WRITING' ? 'writing-eval' : 'speaking-eval',
      payload,
      { jobId: `sub_${payload.submissionId}` },
    );
    return job.id ?? `sub_${payload.submissionId}`;
  }

  async getFailedJobs(limit = 50) {
    const jobs = await this.submissionsQueue.getFailed(0, limit - 1);
    return jobs.map((job) => ({
      id: job.id,
      name: job.name,
      data: job.data,
      failedReason: job.failedReason,
      attemptsMade: job.attemptsMade,
      timestamp: job.timestamp,
    }));
  }

  async retryFailedJob(jobId: string): Promise<boolean> {
    const job = await this.submissionsQueue.getJob(jobId);
    if (!job) return false;
    await job.retry();
    return true;
  }

  async onModuleDestroy(): Promise<void> {
    await this.submissionEvents?.close();
    await this.submissionsQueue.close();
  }
}
