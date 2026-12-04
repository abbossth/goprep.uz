import { describe, expect, it } from 'vitest';
import {
  applyActivityToStreak,
  buildDailyPlan,
  currentOverallEstimate,
  effectiveStreak,
  forecastBand,
  levelForXp,
  studyDayKey,
} from '../progress/progress.js';

describe('studyDayKey', () => {
  it('uses Tashkent local midnight (UTC+5)', () => {
    expect(studyDayKey(new Date('2026-12-04T18:59:00Z'))).toBe('2026-12-04');
    expect(studyDayKey(new Date('2026-12-04T19:00:00Z'))).toBe('2026-12-05');
  });
});

describe('streaks', () => {
  const base = { streakDays: 3, longestStreak: 5, lastActiveAt: new Date('2026-12-03T10:00:00Z') };

  it('starts at 1 for a first activity', () => {
    const s = applyActivityToStreak(
      { streakDays: 0, longestStreak: 0, lastActiveAt: null },
      new Date(),
    );
    expect(s.streakDays).toBe(1);
    expect(s.longestStreak).toBe(1);
  });

  it('keeps the streak on the same day and extends it on the next day', () => {
    expect(applyActivityToStreak(base, new Date('2026-12-03T15:00:00Z')).streakDays).toBe(3);
    expect(applyActivityToStreak(base, new Date('2026-12-04T09:00:00Z')).streakDays).toBe(4);
  });

  it('restarts after a missed day and tracks the longest streak', () => {
    const s = applyActivityToStreak(base, new Date('2026-12-06T09:00:00Z'));
    expect(s.streakDays).toBe(1);
    expect(s.longestStreak).toBe(5);
  });

  it('shows a lapsed streak as 0 but keeps yesterday’s streak alive today', () => {
    expect(effectiveStreak(base, new Date('2026-12-04T12:00:00Z'))).toBe(3);
    expect(effectiveStreak(base, new Date('2026-12-05T12:00:00Z'))).toBe(0);
  });
});

describe('levelForXp', () => {
  it('maps XP to levels at 0, 50, 200, 450', () => {
    expect(levelForXp(0).level).toBe(1);
    expect(levelForXp(49).level).toBe(1);
    expect(levelForXp(50).level).toBe(2);
    expect(levelForXp(200).level).toBe(3);
    expect(levelForXp(125)).toMatchObject({ currentLevelXp: 50, nextLevelXp: 200, progress: 0.5 });
  });
});

describe('forecast', () => {
  it('averages the available skills with IELTS rounding', () => {
    expect(
      currentOverallEstimate({ listening: null, reading: null, writing: null, speaking: null }),
    ).toBeNull();
    expect(
      currentOverallEstimate({ listening: 6.5, reading: 6.0, writing: 5.5, speaking: null }),
    ).toBe(6.0);
    expect(currentOverallEstimate({ listening: 7, reading: 6.5, writing: 6, speaking: 6.5 })).toBe(
      6.5,
    );
  });

  it('grows with time and consistency but is capped', () => {
    expect(forecastBand({ current: 6, daysUntilExam: null, activeDaysLast14: 10 })).toBeNull();
    expect(forecastBand({ current: 6, daysUntilExam: 0, activeDaysLast14: 10 })).toBe(6);
    expect(forecastBand({ current: 6, daysUntilExam: 28, activeDaysLast14: 10 })).toBe(6.5);
    expect(forecastBand({ current: 6, daysUntilExam: 28, activeDaysLast14: 0 })).toBe(6);
    expect(forecastBand({ current: 6, daysUntilExam: 365, activeDaysLast14: 14 })).toBe(7.5);
    expect(forecastBand({ current: 8.5, daysUntilExam: 365, activeDaysLast14: 14 })).toBe(9);
  });
});

describe('buildDailyPlan', () => {
  it('starts with Ustoz, then the untried/weakest skill, and marks done tasks', () => {
    const plan = buildDailyPlan({
      bands: { listening: 7, reading: 6.5, writing: null, speaking: 6 },
      dayKey: '2026-12-04',
      doneToday: { TUTOR: true },
    });
    expect(plan).toHaveLength(3);
    expect(plan[0]).toMatchObject({ kind: 'TUTOR', done: true });
    expect(plan[1]).toMatchObject({ kind: 'WRITING', done: false });
    expect(new Set(plan.map((t) => t.kind)).size).toBe(3);
  });

  it('rotates the second skill by day', () => {
    const bands = { listening: 7, reading: 7, writing: 7, speaking: 5 };
    const seconds = ['2026-12-04', '2026-12-05', '2026-12-06'].map(
      (dayKey) => buildDailyPlan({ bands, dayKey, doneToday: {} })[2]!.kind,
    );
    expect(new Set(seconds).size).toBe(3);
  });
});
