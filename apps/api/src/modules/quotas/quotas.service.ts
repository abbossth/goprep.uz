import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Prisma } from '@goprep/db';
import {
  DEFAULT_FREE_PLAN_LIMITS,
  evaluateQuota,
  getQuotaLimitForFeature,
  getUtcWeekKey,
  type PlanQuotaLimits,
  type QuotaCheckResult,
  type QuotaFeature,
} from '@goprep/shared';
import { PrismaService } from '../../common/prisma.service.js';
import { RedisService } from '../../common/redis.service.js';

const QUOTA_FIELD = {
  WRITING_CHECK: 'writingChecksUsed',
  SPEAKING_MOCK: 'speakingMocksUsed',
  TUTOR_MESSAGE: 'tutorMessagesUsed',
} as const satisfies Record<QuotaFeature, string>;

const DEFAULT_TTS_DAILY_LIMIT = 30;

@Injectable()
export class QuotasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async getActivePlanLimits(
    userId: string,
  ): Promise<{ planName: string; limits: PlanQuotaLimits }> {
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

  /**
   * Atomically checks and consumes one unit of a weekly quota.
   *
   * The check and the increment happen in a single `UPDATE ... WHERE used < limit`, so concurrent
   * requests cannot both pass the check and push usage over the limit (Postgres re-evaluates the
   * WHERE clause after taking the row lock).
   */
  async assertAndConsume(userId: string, feature: QuotaFeature): Promise<QuotaCheckResult> {
    const weekKey = getUtcWeekKey();
    const { limits } = await this.getActivePlanLimits(userId);
    const limit = getQuotaLimitForFeature(limits, feature);
    const field = QUOTA_FIELD[feature];

    const quotaRow = await this.prisma.client.quota.upsert({
      where: { userId_weekKey: { userId, weekKey } },
      update: {},
      create: { userId, weekKey },
    });

    const underLimit: Prisma.QuotaWhereInput = limit < 0 ? {} : { [field]: { lt: limit } };
    const { count } = await this.prisma.client.quota.updateMany({
      where: { id: quotaRow.id, ...underLimit },
      data: { [field]: { increment: 1 } },
    });

    if (count === 0) {
      const current =
        (await this.prisma.client.quota.findUnique({ where: { id: quotaRow.id } })) ?? quotaRow;
      const result = evaluateQuota(limits, current, feature);
      throw new ForbiddenException({
        code: 'QUOTA_EXCEEDED',
        message: `Weekly limit reached for ${feature} (${result.used}/${result.limit}). Upgrade to Pro for higher limits.`,
        quota: result,
      });
    }

    // Mirror counter in Redis with 8-day TTL for fast telemetry
    const redisKey = `quota:${userId}:${weekKey}:${feature}`;
    try {
      await this.redis.client.incr(redisKey);
      await this.redis.client.expire(redisKey, 8 * 86_400);
    } catch {
      // DB remains authoritative if Redis is briefly unavailable
    }

    const updated =
      (await this.prisma.client.quota.findUnique({ where: { id: quotaRow.id } })) ?? quotaRow;
    return { ...evaluateQuota(limits, updated, feature), allowed: true };
  }

  /**
   * Gives back one unit consumed by `assertAndConsume` when the work it paid for never happened
   * (e.g. the submission could not be stored or queued). Never drops below zero.
   */
  async release(userId: string, feature: QuotaFeature, weekKey = getUtcWeekKey()): Promise<void> {
    const field = QUOTA_FIELD[feature];
    await this.prisma.client.quota.updateMany({
      where: { userId, weekKey, [field]: { gt: 0 } },
      data: { [field]: { decrement: 1 } },
    });
    try {
      await this.redis.client.decr(`quota:${userId}:${weekKey}:${feature}`);
    } catch {
      // Telemetry only
    }
  }

  /**
   * Caps how many *new* (uncached) TTS clips one user can generate per UTC day, so the TTS
   * endpoints cannot be used to spend the Gemini budget. Cached clips are free and not counted.
   * Fails closed: if Redis is unavailable we refuse rather than allow unmetered spending.
   */
  async assertTtsBudget(userId: string): Promise<void> {
    const limit = Number(process.env.TTS_DAILY_LIMIT || DEFAULT_TTS_DAILY_LIMIT);
    const day = new Date().toISOString().slice(0, 10);
    let allowed: boolean;
    try {
      allowed = await this.redis.checkRateLimit(`tts:daily:${userId}:${day}`, limit, 86_400);
    } catch {
      throw new ServiceUnavailableException('Audio generation is temporarily unavailable');
    }
    if (!allowed) {
      throw new HttpException(
        { code: 'TTS_DAILY_LIMIT', message: `Daily audio generation limit reached (${limit}).` },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
