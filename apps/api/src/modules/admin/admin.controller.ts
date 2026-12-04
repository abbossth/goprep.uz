import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { GEMINI_API_KEY_SETTING, encryptSecret, lastFour } from '@goprep/db';
import { getUtcWeekKey, verifyGeminiApiKey } from '@goprep/shared';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  CurrentUser,
  JwtAuthGuard,
  Roles,
  RolesGuard,
  type AuthUserPayload,
} from '../../common/auth.guard.js';
import { PrismaService } from '../../common/prisma.service.js';
import { AiProvider } from '../../common/ai.provider.js';
import { QueueService } from '../../common/queue.service.js';
import { StorageService } from '../../common/storage.service.js';

const SetAiKeySchema = z.object({
  apiKey: z
    .string()
    .trim()
    .min(20)
    .max(200)
    .regex(/^[A-Za-z0-9._-]+$/),
});

const UpdatePlanSchema = z.object({
  writingChecksPerWeek: z.number().int().min(-1).max(1000).optional(),
  speakingMocksPerWeek: z.number().int().min(-1).max(1000).optional(),
  tutorMessagesPerWeek: z.number().int().min(-1).max(5000).optional(),
  priceUzs: z.number().int().min(0).optional(),
  liveSpeakingEnabled: z.boolean().optional(),
});

const CreateBandRowSchema = z.object({
  skill: z.enum(['LISTENING', 'READING', 'WRITING', 'SPEAKING']),
  testType: z.enum(['ACADEMIC', 'GENERAL_TRAINING']),
  minRaw: z.number().int().min(0).max(40),
  maxRaw: z.number().int().min(0).max(40),
  band: z.number().min(0).max(9),
});

const CreateTestSchema = z.object({
  slug: z.string().trim().min(3).max(120),
  title: z.string().trim().min(3).max(200),
  description: z.string().max(1000).optional(),
  skill: z.enum(['LISTENING', 'READING', 'WRITING', 'SPEAKING']),
  testType: z.enum(['ACADEMIC', 'GENERAL_TRAINING']).default('ACADEMIC'),
  durationSec: z.number().int().min(60).max(7200),
  isSample: z.boolean().default(false),
  isPublished: z.boolean().default(true),
});

const UpdateTestSchema = CreateTestSchema.partial();

const CreateSectionSchema = z.object({
  orderIndex: z.number().int().min(1),
  title: z.string().trim().min(1).max(200),
  passageText: z.string().max(20000).optional(),
  audioUrl: z.string().max(1000).optional(),
  imageUrl: z.string().max(1000).optional(),
});

const CreateQuestionSchema = z.object({
  orderIndex: z.number().int().min(1),
  type: z.enum([
    'MCQ',
    'TRUE_FALSE_NOT_GIVEN',
    'YES_NO_NOT_GIVEN',
    'MATCHING_HEADINGS',
    'SENTENCE_COMPLETION',
    'SUMMARY_COMPLETION',
    'NOTE_COMPLETION',
    'MAP_LABELLING',
    'WRITING_PROMPT',
    'SPEAKING_PART',
  ]),
  prompt: z.string().trim().min(2).max(4000),
  options: z.array(z.string()).optional(),
  correctAnswer: z.union([z.string(), z.array(z.string())]).optional(),
  acceptedVariants: z.array(z.string()).optional(),
  explanation: z.string().max(2000).optional(),
  points: z.number().int().min(1).max(10).default(1),
});

const UpdateUserRoleSchema = z.object({
  role: z.enum(['STUDENT', 'TEACHER', 'ADMIN']),
});

const PresignAdminMediaSchema = z.object({
  kind: z.enum(['audio', 'image']),
  mimeType: z.enum([
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/webm',
    'audio/ogg',
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/svg+xml',
  ]),
  fileSizeBytes: z
    .number()
    .int()
    .min(100)
    .max(50 * 1024 * 1024),
});

@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly storage: StorageService,
    private readonly aiProvider: AiProvider,
  ) {}

  private async logAudit(
    userId: string,
    action: string,
    entity: string,
    entityId?: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    await this.prisma.client.auditLog.create({
      data: {
        userId,
        action,
        entity,
        entityId: entityId ?? null,
        metadata: (metadata ?? undefined) as object | undefined,
      },
    });
  }

  /** Which Gemini key the platform uses right now. Never returns the key itself. */
  @Get('settings/ai')
  async getAiSettings() {
    const [resolved, row] = await Promise.all([
      this.aiProvider.resolveKey(),
      this.prisma.client.platformSetting.findUnique({ where: { key: GEMINI_API_KEY_SETTING } }),
    ]);
    const updatedBy = row?.updatedById
      ? await this.prisma.client.user.findUnique({
          where: { id: row.updatedById },
          select: { name: true, email: true },
        })
      : null;
    return {
      source: resolved.source,
      last4: resolved.apiKey ? lastFour(resolved.apiKey) : null,
      error: resolved.error ?? null,
      envConfigured: Boolean(process.env.GEMINI_API_KEY),
      updatedAt: row?.updatedAt ?? null,
      updatedBy,
    };
  }

  /** Verifies the key with Google, then stores it encrypted; it takes effect without a redeploy. */
  @Put('settings/ai')
  async setAiKey(@CurrentUser() user: AuthUserPayload, @Body() body: unknown) {
    const parsed = SetAiKeySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'INVALID_KEY', message: 'Invalid API key format' });
    }
    const { apiKey } = parsed.data;
    const check = await verifyGeminiApiKey(apiKey);
    if (!check.ok) {
      if (check.reason === 'invalid') {
        throw new BadRequestException({ code: 'INVALID_KEY', message: 'Google rejected this key' });
      }
      throw new ServiceUnavailableException({
        code: 'KEY_CHECK_FAILED',
        message: 'Could not reach Google to check the key',
      });
    }
    const value = encryptSecret(apiKey);
    await this.prisma.client.platformSetting.upsert({
      where: { key: GEMINI_API_KEY_SETTING },
      update: { value, updatedById: user.userId },
      create: { key: GEMINI_API_KEY_SETTING, value, updatedById: user.userId },
    });
    this.aiProvider.invalidate();
    await this.logAudit(user.userId, 'AI_KEY_SET', 'PlatformSetting', GEMINI_API_KEY_SETTING, {
      last4: lastFour(apiKey),
    });
    return this.getAiSettings();
  }

  /** Removes the in-app key; the platform falls back to GEMINI_API_KEY. */
  @Delete('settings/ai')
  async clearAiKey(@CurrentUser() user: AuthUserPayload) {
    await this.prisma.client.platformSetting.deleteMany({ where: { key: GEMINI_API_KEY_SETTING } });
    this.aiProvider.invalidate();
    await this.logAudit(user.userId, 'AI_KEY_CLEARED', 'PlatformSetting', GEMINI_API_KEY_SETTING);
    return this.getAiSettings();
  }

  @Get('overview')
  async overview(): Promise<Record<string, unknown>> {
    const [
      userCount,
      submissionCount,
      failedSubmissions,
      aiUsageByModel,
      recentAiUsage,
      failedJobs,
      plans,
      bandTables,
      tests,
      auditLogs,
    ] = await Promise.all([
      this.prisma.client.user.count(),
      this.prisma.client.submission.count(),
      this.prisma.client.submission.findMany({
        where: { status: 'FAILED' },
        orderBy: { updatedAt: 'desc' },
        take: 25,
      }),
      this.prisma.client.aiUsage.groupBy({
        by: ['feature', 'model'],
        _sum: {
          inputTokens: true,
          outputTokens: true,
          audioSeconds: true,
          estimatedCostUsd: true,
        },
        _count: true,
      }),
      this.prisma.client.aiUsage.findMany({
        where: { createdAt: { gte: new Date(Date.now() - 14 * 86_400_000) } },
        select: { createdAt: true, estimatedCostUsd: true, userId: true },
      }),
      this.queue.getFailedJobs(25),
      this.prisma.client.plan.findMany({ orderBy: { priceUzs: 'asc' } }),
      this.prisma.client.bandConversionTable.findMany({
        orderBy: [{ skill: 'asc' }, { testType: 'asc' }, { minRaw: 'desc' }],
      }),
      this.prisma.client.test.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          sections: {
            orderBy: { orderIndex: 'asc' },
            include: { questions: { orderBy: { orderIndex: 'asc' } } },
          },
        },
      }),
      this.prisma.client.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    ]);

    const costByDay = new Map<string, number>();
    for (const row of recentAiUsage) {
      const day = row.createdAt.toISOString().slice(0, 10);
      costByDay.set(day, Number(((costByDay.get(day) ?? 0) + row.estimatedCostUsd).toFixed(6)));
    }

    return {
      metrics: {
        userCount,
        submissionCount,
        failedSubmissionsCount: failedSubmissions.length,
      },
      aiUsageByModel,
      aiCostByDay: [...costByDay.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([day, estimatedCostUsd]) => ({ day, estimatedCostUsd })),
      failedSubmissions,
      failedJobs,
      plans,
      bandTables,
      tests,
      auditLogs,
    };
  }

  @Get('users')
  async listUsers(@Query('q') q?: string) {
    const users = await this.prisma.client.user.findMany({
      where: q
        ? {
            OR: [
              { email: { contains: q, mode: 'insensitive' } },
              { name: { contains: q, mode: 'insensitive' } },
            ],
          }
        : undefined,
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        emailVerified: true,
        createdAt: true,
      },
    });
    return { users };
  }

  @Patch('users/:id/role')
  async updateUserRole(
    @CurrentUser() admin: AuthUserPayload,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const parsed = UpdateUserRoleSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const user = await this.prisma.client.user.update({
      where: { id },
      data: { role: parsed.data.role },
      select: { id: true, email: true, role: true },
    });
    await this.logAudit(admin.userId, 'USER_ROLE_UPDATE', 'User', id, { role: parsed.data.role });
    return { user };
  }

  @Post('users/:id/reset-quota')
  async resetUserQuota(@CurrentUser() admin: AuthUserPayload, @Param('id') id: string) {
    const weekKey = getUtcWeekKey();
    await this.prisma.client.quota.upsert({
      where: { userId_weekKey: { userId: id, weekKey } },
      update: { writingChecksUsed: 0, speakingMocksUsed: 0, tutorMessagesUsed: 0 },
      create: { userId: id, weekKey },
    });
    await this.logAudit(admin.userId, 'QUOTA_RESET', 'Quota', id, { weekKey });
    return { reset: true, weekKey };
  }

  @Get('submissions')
  async listSubmissions(@Query('status') status?: string) {
    const items = await this.prisma.client.submission.findMany({
      where: status ? { status: status as 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED' } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        user: { select: { email: true, name: true } },
        evaluation: { select: { overallBand: true, model: true } },
      },
    });
    return { items };
  }

  @Post('media/presign')
  async presignAdminMedia(@Body() body: unknown) {
    const parsed = PresignAdminMediaSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const ext = parsed.data.mimeType.split('/')[1]?.replace('+xml', '') || 'bin';
    const objectKey = `admin-media/${parsed.data.kind}/${randomUUID()}.${ext}`;
    return this.storage.createPresignedUploadUrl({
      objectKey,
      mimeType: parsed.data.mimeType,
      contentLength: parsed.data.fileSizeBytes,
      expiresInSeconds: 600,
    });
  }

  @Post('tests')
  async createTest(@CurrentUser() admin: AuthUserPayload, @Body() body: unknown) {
    const parsed = CreateTestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const test = await this.prisma.client.test.create({ data: parsed.data });
    await this.logAudit(admin.userId, 'TEST_CREATE', 'Test', test.id, { slug: test.slug });
    return { test };
  }

  @Patch('tests/:id')
  async updateTest(
    @CurrentUser() admin: AuthUserPayload,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const parsed = UpdateTestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const test = await this.prisma.client.test.update({ where: { id }, data: parsed.data });
    await this.logAudit(admin.userId, 'TEST_UPDATE', 'Test', id, parsed.data);
    return { test };
  }

  @Delete('tests/:id')
  async deleteTest(@CurrentUser() admin: AuthUserPayload, @Param('id') id: string) {
    await this.prisma.client.test.delete({ where: { id } });
    await this.logAudit(admin.userId, 'TEST_DELETE', 'Test', id);
    return { deleted: true };
  }

  @Post('tests/:testId/sections')
  async createSection(
    @CurrentUser() admin: AuthUserPayload,
    @Param('testId') testId: string,
    @Body() body: unknown,
  ) {
    const parsed = CreateSectionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const section = await this.prisma.client.section.create({
      data: { testId, ...parsed.data },
    });
    await this.logAudit(admin.userId, 'SECTION_CREATE', 'Section', section.id, { testId });
    return { section };
  }

  @Post('sections/:sectionId/questions')
  async createQuestion(
    @CurrentUser() admin: AuthUserPayload,
    @Param('sectionId') sectionId: string,
    @Body() body: unknown,
  ) {
    const parsed = CreateQuestionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const question = await this.prisma.client.question.create({
      data: {
        sectionId,
        orderIndex: parsed.data.orderIndex,
        type: parsed.data.type,
        prompt: parsed.data.prompt,
        options: parsed.data.options as object | undefined,
        correctAnswer: parsed.data.correctAnswer as object | undefined,
        acceptedVariants: parsed.data.acceptedVariants as object | undefined,
        explanation: parsed.data.explanation,
        points: parsed.data.points,
      },
    });
    await this.logAudit(admin.userId, 'QUESTION_CREATE', 'Question', question.id, { sectionId });
    return { question };
  }

  @Delete('questions/:id')
  async deleteQuestion(@CurrentUser() admin: AuthUserPayload, @Param('id') id: string) {
    await this.prisma.client.question.delete({ where: { id } });
    await this.logAudit(admin.userId, 'QUESTION_DELETE', 'Question', id);
    return { deleted: true };
  }

  @Post('jobs/:jobId/retry')
  async retryJob(@CurrentUser() admin: AuthUserPayload, @Param('jobId') jobId: string) {
    const ok = await this.queue.retryFailedJob(jobId);
    if (!ok) {
      throw new NotFoundException('Job not found in BullMQ');
    }
    await this.logAudit(admin.userId, 'JOB_RETRY', 'QueueJob', jobId);
    return { retried: true, jobId };
  }

  @Delete('jobs/:jobId')
  async discardJob(@CurrentUser() admin: AuthUserPayload, @Param('jobId') jobId: string) {
    const ok = await this.queue.discardFailedJob(jobId);
    if (!ok) {
      throw new NotFoundException('Job not found in BullMQ');
    }
    await this.logAudit(admin.userId, 'JOB_DISCARD', 'QueueJob', jobId);
    return { discarded: true, jobId };
  }

  @Patch('plans/:id')
  async updatePlan(
    @CurrentUser() admin: AuthUserPayload,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const parsed = UpdatePlanSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const plan = await this.prisma.client.plan.update({
      where: { id },
      data: parsed.data,
    });
    await this.logAudit(admin.userId, 'PLAN_UPDATE', 'Plan', id, parsed.data);
    return { plan };
  }

  @Post('band-tables')
  async addBandTableRow(@CurrentUser() admin: AuthUserPayload, @Body() body: unknown) {
    const parsed = CreateBandRowSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const row = await this.prisma.client.bandConversionTable.create({
      data: parsed.data,
    });
    await this.logAudit(
      admin.userId,
      'BAND_ROW_CREATE',
      'BandConversionTable',
      row.id,
      parsed.data,
    );
    return { row };
  }

  @Delete('band-tables/:id')
  async deleteBandTableRow(@CurrentUser() admin: AuthUserPayload, @Param('id') id: string) {
    await this.prisma.client.bandConversionTable.delete({ where: { id } });
    await this.logAudit(admin.userId, 'BAND_ROW_DELETE', 'BandConversionTable', id);
    return { deleted: true };
  }
}
