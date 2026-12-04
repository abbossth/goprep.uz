import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FREE_PLAN_LIMITS,
  evaluateQuota,
  getUtcWeekKey,
} from '../quota/quota.js';

describe('Quota Logic', () => {
  it('enforces weekly Free plan limits', () => {
    const allowed = evaluateQuota(
      DEFAULT_FREE_PLAN_LIMITS,
      { writingChecksUsed: 1, speakingMocksUsed: 0, tutorMessagesUsed: 0 },
      'WRITING_CHECK',
    );
    expect(allowed.allowed).toBe(true);
    expect(allowed.remaining).toBe(1);

    const blocked = evaluateQuota(
      DEFAULT_FREE_PLAN_LIMITS,
      { writingChecksUsed: 2, speakingMocksUsed: 1, tutorMessagesUsed: 25 },
      'WRITING_CHECK',
    );
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);

    const speakingBlocked = evaluateQuota(
      DEFAULT_FREE_PLAN_LIMITS,
      { writingChecksUsed: 0, speakingMocksUsed: 1, tutorMessagesUsed: 0 },
      'SPEAKING_MOCK',
    );
    expect(speakingBlocked.allowed).toBe(false);
  });

  it('supports unlimited quotas when limit is negative', () => {
    const res = evaluateQuota(
      { writingChecksPerWeek: -1, speakingMocksPerWeek: -1, tutorMessagesPerWeek: -1 },
      { writingChecksUsed: 99, speakingMocksUsed: 50, tutorMessagesUsed: 1000 },
      'WRITING_CHECK',
    );
    expect(res.allowed).toBe(true);
    expect(res.remaining).toBe(Number.POSITIVE_INFINITY);
  });

  it('computes deterministic UTC ISO week keys', () => {
    const key = getUtcWeekKey(new Date('2026-12-03T12:00:00Z'));
    expect(key).toMatch(/^2026-W\d{2}$/);
  });
});
