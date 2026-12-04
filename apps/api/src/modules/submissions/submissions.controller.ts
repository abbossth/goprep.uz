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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AI_SCORE_DISCLAIMER,
  MAX_AUDIO_UPLOAD_BYTES,
  CreateSpeakingSubmissionSchema,
  CreateWritingSubmissionSchema,
  PresignAudioUploadSchema,
} from '@goprep/shared';
import { randomUUID } from 'node:crypto';
import {
  CurrentUser,
  JwtAuthGuard,
  RateLimitGuard,
  type AuthUserPayload,
} from '../../common/auth.guard.js';
import { PrismaService } from '../../common/prisma.service.js';
import { QueueService } from '../../common/queue.service.js';
import { StorageService } from '../../common/storage.service.js';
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
  ) {}

  @Post('writing')
  @HttpCode(HttpStatus.ACCEPTED)
  async submitWriting(@CurrentUser() user: AuthUserPayload, @Body() body: unknown) {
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
      });

      // Bookkeeping only (the job id is deterministic: `sub_<id>`). The job is already queued,
      // so a failure here must not trigger a quota refund for work that will still run.
      await this.prisma.client.submission
        .update({ where: { id: submission.id }, data: { jobId } })
        .catch(() => undefined);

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
    const presigned = await this.storage.createPresignedUploadUrl({
      objectKey,
      mimeType: parsed.data.mimeType,
      contentLength: parsed.data.fileSizeBytes,
      expiresInSeconds: 600,
    });

    return presigned;
  }

  @Post('speaking')
  @HttpCode(HttpStatus.ACCEPTED)
  async submitSpeaking(@CurrentUser() user: AuthUserPayload, @Body() body: unknown) {
    const parsed = CreateSpeakingSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    if (!parsed.data.audioObjectKey.startsWith(`speaking/${user.userId}/`)) {
      throw new BadRequestException('Invalid audio object key ownership');
    }

    // Verify the upload actually landed (and is within limits) before charging the user's quota.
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
      });

      // Bookkeeping only (the job id is deterministic: `sub_<id>`). The job is already queued,
      // so a failure here must not trigger a quota refund for work that will still run.
      await this.prisma.client.submission
        .update({ where: { id: submission.id }, data: { jobId } })
        .catch(() => undefined);

      return {
        submissionId: submission.id,
        status: submission.status,
        jobId,
        disclaimer: AI_SCORE_DISCLAIMER,
      };
    });
  }

  /** Runs the post-charge work; if it throws, the consumed quota unit is given back. */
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
}
