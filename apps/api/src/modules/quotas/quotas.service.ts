import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  DEFAULT_FREE_PLAN_LIMITS,
  evaluateQuota,
  getUtcWeekKey,
  type PlanQuotaLimits,
  type QuotaCheckResult,
  type QuotaFeature,
} from '@goprep/shared';
import { PrismaService } from '../../common/prisma.service.js';
import { RedisService } from '../../common/redis.service.js';

@Injectable()
export class QuotasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async getActivePlanLimits(userId: string): Promise<{ planName: string; limits: PlanQuotaLimits }> {
    const sub = await this.prisma.client.subscription.findFirst({
      where: {
        userId,
        status: 'ACTIVE',
        currentPeriodEnd: { gt: new Date() },
      },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });

    if (!sub) {
      const freePlan = await this.prisma.client.plan.findUnique({ where: { slug: 'free' } });
      if (!freePlan) {
        return { planName: 'Free', limits: DEFAULT_FREE_PLAN_LIMITS };
      }
      return {
        planName: freePlan.name,
        limits: {
          writingChecksPerWeek: freePlan.writingChecksPerWeek,
          speakingMocksPerWeek: freePlan.speakingMocksPerWeek,
          tutorMessagesPerWeek: freePlan.tutorMessagesPerWeek,
        },
      };
    }

    return {
      planName: sub.plan.name,
      limits: {
        writingChecksPerWeek: sub.plan.writingChecksPerWeek,
        speakingMocksPerWeek: sub.plan.speakingMocksPerWeek,
        tutorMessagesPerWeek: sub.plan.tutorMessagesPerWeek,
      },
    };
  }

  async getSnapshot(userId: string) {
    const weekKey = getUtcWeekKey();
    const { planName, limits } = await this.getActivePlanLimits(userId);
    const quotaRow = await this.prisma.client.quota.findUnique({
      where: { userId_weekKey: { userId, weekKey } },
    });

    const usage = {
      writingChecksUsed: quotaRow?.writingChecksUsed ?? 0,
      speakingMocksUsed: quotaRow?.speakingMocksUsed ?? 0,
      tutorMessagesUsed: quotaRow?.tutorMessagesUsed ?? 0,
    };

    return {
      planName,
      weekKey,
      limits,
      usage,
      checks: {
        WRITING_CHECK: evaluateQuota(limits, usage, 'WRITING_CHECK'),
        SPEAKING_MOCK: evaluateQuota(limits, usage, 'SPEAKING_MOCK'),
        TUTOR_MESSAGE: evaluateQuota(limits, usage, 'TUTOR_MESSAGE'),
      },
    };
  }

  async assertAndConsume(userId: string, feature: QuotaFeature): Promise<QuotaCheckResult> {
    const weekKey = getUtcWeekKey();
    const { limits } = await this.getActivePlanLimits(userId);

    const quotaRow = await this.prisma.client.quota.upsert({
      where: { userId_weekKey: { userId, weekKey } },
      update: {},
      create: { userId, weekKey },
    });

    const result = evaluateQuota(limits, quotaRow, feature);
    if (!result.allowed) {
      throw new ForbiddenException({
        code: 'QUOTA_EXCEEDED',
        message: `Weekly limit reached for ${feature} (${result.used}/${result.limit}). Upgrade to Pro for higher limits.`,
        quota: result,
      });
    }

    const field =
      feature === 'WRITING_CHECK'
        ? 'writingChecksUsed'
        : feature === 'SPEAKING_MOCK'
          ? 'speakingMocksUsed'
          : 'tutorMessagesUsed';

    await this.prisma.client.quota.update({
      where: { id: quotaRow.id },
      data: { [field]: { increment: 1 } },
    });

    // Mirror counter in Redis with 8-day TTL for fast telemetry
    const redisKey = `quota:${userId}:${weekKey}:${feature}`;
    try {
      await this.redis.client.incr(redisKey);
      await this.redis.client.expire(redisKey, 8 * 86_400);
    } catch {
      // DB remains authoritative if Redis is briefly unavailable
    }

    return {
      ...result,
      used: result.used + 1,
      remaining: Number.isFinite(result.remaining) ? Math.max(0, result.remaining - 1) : result.remaining,
    };
  }
}
