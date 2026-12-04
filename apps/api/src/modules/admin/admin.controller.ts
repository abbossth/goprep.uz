import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { JwtAuthGuard, Roles, RolesGuard } from '../../common/auth.guard.js';
import { PrismaService } from '../../common/prisma.service.js';
import { QueueService } from '../../common/queue.service.js';

const UpdatePlanSchema = z.object({
  writingChecksPerWeek: z.number().int().min(-1).max(1000).optional(),
  speakingMocksPerWeek: z.number().int().min(-1).max(1000).optional(),
  tutorMessagesPerWeek: z.number().int().min(-1).max(5000).optional(),
  priceUzs: z.number().int().min(0).optional(),
});

const CreateBandRowSchema = z.object({
  skill: z.enum(['LISTENING', 'READING', 'WRITING', 'SPEAKING']),
  testType: z.enum(['ACADEMIC', 'GENERAL_TRAINING']),
  minRaw: z.number().int().min(0).max(40),
  maxRaw: z.number().int().min(0).max(40),
  band: z.number().min(0).max(9),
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
  ) {}

  @Get('overview')
  async overview(): Promise<Record<string, unknown>> {
    const [
      userCount,
      submissionCount,
      failedSubmissions,
      aiUsageByModel,
      failedJobs,
      plans,
      bandTables,
      tests,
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
      this.queue.getFailedJobs(25),
      this.prisma.client.plan.findMany({ orderBy: { priceUzs: 'asc' } }),
      this.prisma.client.bandConversionTable.findMany({
        orderBy: [{ skill: 'asc' }, { testType: 'asc' }, { minRaw: 'desc' }],
      }),
      this.prisma.client.test.findMany({ orderBy: { createdAt: 'desc' } }),
    ]);

    return {
      metrics: {
        userCount,
        submissionCount,
        failedSubmissionsCount: failedSubmissions.length,
      },
      aiUsageByModel,
      failedSubmissions,
      failedJobs,
      plans,
      bandTables,
      tests,
    };
  }

  @Post('jobs/:jobId/retry')
  async retryJob(@Param('jobId') jobId: string) {
    const ok = await this.queue.retryFailedJob(jobId);
    if (!ok) {
      throw new NotFoundException('Job not found in BullMQ');
    }
    return { retried: true, jobId };
  }

  @Patch('plans/:id')
  async updatePlan(@Param('id') id: string, @Body() body: unknown) {
    const parsed = UpdatePlanSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const plan = await this.prisma.client.plan.update({
      where: { id },
      data: parsed.data,
    });
    return { plan };
  }

  @Post('band-tables')
  async addBandTableRow(@Body() body: unknown) {
    const parsed = CreateBandRowSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const row = await this.prisma.client.bandConversionTable.create({
      data: parsed.data,
    });
    return { row };
  }
}
