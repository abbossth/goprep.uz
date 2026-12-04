import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue, QueueEvents } from 'bullmq';

export const SUBMISSION_QUEUE_NAME = process.env.SUBMISSION_QUEUE_NAME || 'ai-submissions';

export interface WritingJobPayload {
  kind: 'WRITING';
  submissionId: string;
  userId: string;
  requestId?: string;
}

export interface SpeakingJobPayload {
  kind: 'SPEAKING';
  submissionId: string;
  userId: string;
  requestId?: string;
}

export type SubmissionJobPayload = WritingJobPayload | SpeakingJobPayload;

@Injectable()
export class QueueService implements OnModuleDestroy {
  public readonly submissionsQueue: Queue<SubmissionJobPayload>;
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
        removeOnFail: false,
      },
    });
    this.submissionEvents =
      process.env.REALTIME_EVENTS === 'true'
        ? new QueueEvents(SUBMISSION_QUEUE_NAME, { connection: this.connection })
        : null;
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

  async discardFailedJob(jobId: string): Promise<boolean> {
    const job = await this.submissionsQueue.getJob(jobId);
    if (!job) return false;
    await job.remove();
    return true;
  }

  async onModuleDestroy(): Promise<void> {
    await this.submissionEvents?.close();
    await this.submissionsQueue.close();
  }
}
