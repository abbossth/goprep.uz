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

    const wordCount = parsed.data.essayText
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;

    const submission = await this.prisma.client.submission.create({
      data: {
        userId: user.userId,
        testId: parsed.data.testId,
        type: parsed.data.taskType,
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

    await this.prisma.client.submission.update({
      where: { id: submission.id },
      data: { jobId },
    });

    return {
      submissionId: submission.id,
      status: submission.status,
      jobId,
      disclaimer: AI_SCORE_DISCLAIMER,
    };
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

    await this.quotas.assertAndConsume(user.userId, 'SPEAKING_MOCK');

    const audioAsset = await this.prisma.client.audioAsset.create({
      data: {
        userId: user.userId,
        objectKey: parsed.data.audioObjectKey,
        mimeType: parsed.data.audioMimeType,
        fileSizeBytes: 0,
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

    await this.prisma.client.submission.update({
      where: { id: submission.id },
      data: { jobId },
    });

    return {
      submissionId: submission.id,
      status: submission.status,
      jobId,
      disclaimer: AI_SCORE_DISCLAIMER,
    };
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
