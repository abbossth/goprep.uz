export type QuotaFeature = 'WRITING_CHECK' | 'SPEAKING_MOCK' | 'TUTOR_MESSAGE';

export interface PlanQuotaLimits {
  writingChecksPerWeek: number;
  speakingMocksPerWeek: number;
  tutorMessagesPerWeek: number;
}

export interface QuotaUsageSnapshot {
  writingChecksUsed: number;
  speakingMocksUsed: number;
  tutorMessagesUsed: number;
}

export interface QuotaCheckResult {
  allowed: boolean;
  feature: QuotaFeature;
  limit: number;
  used: number;
  remaining: number;
}

export const DEFAULT_FREE_PLAN_LIMITS: PlanQuotaLimits = {
  writingChecksPerWeek: 2,
  speakingMocksPerWeek: 1,
  tutorMessagesPerWeek: 25,
};

export const DEFAULT_PRO_PLAN_LIMITS: PlanQuotaLimits = {
  writingChecksPerWeek: 30,
  speakingMocksPerWeek: 15,
  tutorMessagesPerWeek: 500,
};

export function getQuotaLimitForFeature(limits: PlanQuotaLimits, feature: QuotaFeature): number {
  switch (feature) {
    case 'WRITING_CHECK':
      return limits.writingChecksPerWeek;
    case 'SPEAKING_MOCK':
      return limits.speakingMocksPerWeek;
    case 'TUTOR_MESSAGE':
      return limits.tutorMessagesPerWeek;
  }
}

export function getQuotaUsedForFeature(usage: QuotaUsageSnapshot, feature: QuotaFeature): number {
  switch (feature) {
    case 'WRITING_CHECK':
      return usage.writingChecksUsed;
    case 'SPEAKING_MOCK':
      return usage.speakingMocksUsed;
    case 'TUTOR_MESSAGE':
      return usage.tutorMessagesUsed;
  }
}

/**
 * Evaluates whether a user has remaining quota for a given feature.
 * A negative limit (e.g. -1) denotes unlimited usage.
 */
export function evaluateQuota(
  limits: PlanQuotaLimits,
  usage: QuotaUsageSnapshot,
  feature: QuotaFeature,
): QuotaCheckResult {
  const limit = getQuotaLimitForFeature(limits, feature);
  const used = Math.max(0, getQuotaUsedForFeature(usage, feature));

  if (limit < 0) {
    return {
      allowed: true,
      feature,
      limit,
      used,
      remaining: Number.POSITIVE_INFINITY,
    };
  }

  const remaining = Math.max(0, limit - used);
  return {
    allowed: used < limit,
    feature,
    limit,
    used,
    remaining,
  };
}

/**
 * Computes the ISO week window key (YYYY-Www) in UTC for Redis quota counters.
 */
export function getUtcWeekKey(date: Date = new Date()): string {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}
