import { roundToNearestHalfBand } from '../band/band.js';

/**
 * Learner progress helpers: study days, streaks, XP levels, band forecast and the daily plan.
 * Pure functions so the API, worker and tests share one definition.
 */

/** Uzbekistan is UTC+5 all year (no DST); a "study day" starts at local midnight. */
export const STUDY_TZ_OFFSET_MINUTES = 5 * 60;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Local calendar day (YYYY-MM-DD in Tashkent) for an instant. */
export function studyDayKey(date: Date, offsetMinutes = STUDY_TZ_OFFSET_MINUTES): string {
  return new Date(date.getTime() + offsetMinutes * 60 * 1000).toISOString().slice(0, 10);
}

/** Whole days between two day keys (b - a). */
export function daysBetweenKeys(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

export function addDaysToKey(key: string, days: number): string {
  return new Date(Date.parse(`${key}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------ */
/* Streak & XP                                                         */
/* ------------------------------------------------------------------ */

export const XP_REWARDS = {
  WRITING: 50,
  SPEAKING: 40,
  READING: 40,
  LISTENING: 40,
  TUTOR_MESSAGE: 5,
  VOICE_SESSION: 30,
} as const;

export type ActivityKind = keyof typeof XP_REWARDS;

export interface StreakState {
  streakDays: number;
  longestStreak: number;
  lastActiveAt: Date | null;
}

/** Streak after an activity at `now`: same day keeps it, next day extends it, a gap restarts at 1. */
export function applyActivityToStreak(state: StreakState, now: Date): StreakState {
  const today = studyDayKey(now);
  let streakDays: number;
  if (!state.lastActiveAt || state.streakDays <= 0) {
    streakDays = 1;
  } else {
    const gap = daysBetweenKeys(studyDayKey(state.lastActiveAt), today);
    streakDays = gap <= 0 ? state.streakDays : gap === 1 ? state.streakDays + 1 : 1;
  }
  return {
    streakDays,
    longestStreak: Math.max(state.longestStreak, streakDays),
    lastActiveAt: now,
  };
}

/** The streak to show: it lapses once a full study day has passed without activity. */
export function effectiveStreak(
  state: Pick<StreakState, 'streakDays' | 'lastActiveAt'>,
  now: Date,
): number {
  if (!state.lastActiveAt || state.streakDays <= 0) return 0;
  const gap = daysBetweenKeys(studyDayKey(state.lastActiveAt), studyDayKey(now));
  return gap <= 1 ? state.streakDays : 0;
}

/** Level n starts at 50·(n−1)² XP: 0, 50, 200, 450, 800 … (quick early wins, slower later). */
export function levelForXp(xp: number) {
  const safe = Math.max(0, Math.floor(xp));
  const level = Math.floor(Math.sqrt(safe / 50)) + 1;
  const currentLevelXp = 50 * (level - 1) ** 2;
  const nextLevelXp = 50 * level ** 2;
  return {
    level,
    xp: safe,
    currentLevelXp,
    nextLevelXp,
    progress: (safe - currentLevelXp) / (nextLevelXp - currentLevelXp),
  };
}

/* ------------------------------------------------------------------ */
/* Band forecast                                                       */
/* ------------------------------------------------------------------ */

export type SkillKey = 'listening' | 'reading' | 'writing' | 'speaking';
export type SkillBands = Record<SkillKey, number | null>;

/** Current overall estimate from whatever skills have a score (IELTS half-band rounding). */
export function currentOverallEstimate(bands: SkillBands): number | null {
  const values = Object.values(bands).filter((v): v is number => typeof v === 'number');
  if (values.length === 0) return null;
  return roundToNearestHalfBand(values.reduce((a, b) => a + b, 0) / values.length);
}

/**
 * Exam-day forecast. Assumes up to ~0.5 band per month of consistent practice,
 * scaled by how many of the last 14 days had activity, capped at +1.5 and 9.0.
 * It is a motivational estimate and the UI must label it as such.
 */
export function forecastBand(params: {
  current: number | null;
  daysUntilExam: number | null;
  activeDaysLast14: number;
}): number | null {
  const { current, daysUntilExam, activeDaysLast14 } = params;
  if (current === null || daysUntilExam === null || daysUntilExam < 0) return null;
  const consistency = Math.min(1, Math.max(0, activeDaysLast14) / 8);
  const weeks = daysUntilExam / 7;
  const gain = Math.min(1.5, weeks * 0.125 * (0.4 + 0.6 * consistency));
  return Math.min(9, roundToNearestHalfBand(current + gain));
}

/* ------------------------------------------------------------------ */
/* Daily plan                                                          */
/* ------------------------------------------------------------------ */

export type PlanTaskKind = 'TUTOR' | 'SPEAKING' | 'WRITING' | 'READING' | 'LISTENING';

export interface PlanTask {
  id: string;
  kind: PlanTaskKind;
  minutes: number;
  xp: number;
  done: boolean;
}

const TASK_META: Record<PlanTaskKind, { minutes: number; xp: number }> = {
  TUTOR: { minutes: 10, xp: 20 },
  SPEAKING: { minutes: 15, xp: XP_REWARDS.SPEAKING },
  WRITING: { minutes: 40, xp: XP_REWARDS.WRITING },
  READING: { minutes: 20, xp: XP_REWARDS.READING },
  LISTENING: { minutes: 20, xp: XP_REWARDS.LISTENING },
};

const SKILL_TO_KIND: Record<SkillKey, PlanTaskKind> = {
  listening: 'LISTENING',
  reading: 'READING',
  writing: 'WRITING',
  speaking: 'SPEAKING',
};

/**
 * Today's plan: a warm-up with Ustoz, then the weakest (or never-tried) skill,
 * then a second skill that rotates by day so every section gets practice.
 */
export function buildDailyPlan(params: {
  bands: SkillBands;
  dayKey: string;
  doneToday: Partial<Record<PlanTaskKind, boolean>>;
}): PlanTask[] {
  const { bands, dayKey, doneToday } = params;
  const order: SkillKey[] = ['speaking', 'writing', 'reading', 'listening'];
  // Untried skills first, then lowest band; stable tie-break by the order above.
  const ranked = [...order].sort((a, b) => {
    const va = bands[a] ?? -1;
    const vb = bands[b] ?? -1;
    return va - vb || order.indexOf(a) - order.indexOf(b);
  });
  const focus = ranked[0]!;
  const rest = ranked.slice(1);
  const dayNumber = Math.floor(Date.parse(`${dayKey}T00:00:00Z`) / DAY_MS);
  const second = rest[dayNumber % rest.length]!;

  const kinds: PlanTaskKind[] = ['TUTOR', SKILL_TO_KIND[focus], SKILL_TO_KIND[second]];
  return kinds.map((kind) => ({
    id: `${dayKey}:${kind}`,
    kind,
    ...TASK_META[kind],
    done: Boolean(doneToday[kind]),
  }));
}
