export const AI_SCORE_DISCLAIMER = 'This is an AI estimate, not an official IELTS score.';

/**
 * Validates and clamps a criterion band score to [0, 9] in 0.5 increments.
 */
export function normalizeCriterionBand(score: number): number {
  if (!Number.isFinite(score)) {
    throw new RangeError(`Invalid band score: ${score}`);
  }
  const clamped = Math.min(9, Math.max(0, score));
  return roundToNearestHalfBand(clamped);
}

/**
 * Rounds any numeric average in [0, 9] to the nearest 0.5 band using official IELTS rules:
 * - Averages ending in .25 round UP to .5 (e.g. 6.25 -> 6.5)
 * - Averages ending in .75 round UP to the next whole band (e.g. 6.75 -> 7.0)
 * - Other values round to nearest 0.5 (e.g. 6.1 -> 6.0, 6.4 -> 6.5)
 */
export function roundToNearestHalfBand(value: number): number {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Invalid band value: ${value}`);
  }
  const clamped = Math.min(9, Math.max(0, value));
  // Guard against IEEE-754 floating-point drift on exact quarters (.25 / .75).
  const doubled = Math.round(clamped * 2 * 1_000_000) / 1_000_000;
  const rounded = Math.floor(doubled + 0.5) / 2;
  return Math.min(9, Math.max(0, rounded));
}

/**
 * Calculates an evaluation band from 4 official criterion scores (0-9 in 0.5 steps).
 */
export function calculateCriteriaBand(criteria: [number, number, number, number]): number {
  const normalized = criteria.map(normalizeCriterionBand);
  const sum = normalized.reduce((acc, v) => acc + v, 0);
  return roundToNearestHalfBand(sum / 4);
}

/**
 * Calculates Writing overall band where Task 2 counts twice as much as Task 1.
 */
export function calculateWritingOverallBand(task1Band: number, task2Band: number): number {
  const t1 = normalizeCriterionBand(task1Band);
  const t2 = normalizeCriterionBand(task2Band);
  return roundToNearestHalfBand((t1 + 2 * t2) / 3);
}

/**
 * Calculates overall IELTS band across the 4 skills: Listening, Reading, Writing, Speaking.
 */
export function calculateOverallIeltsBand(skills: {
  listening: number;
  reading: number;
  writing: number;
  speaking: number;
}): number {
  const sum =
    normalizeCriterionBand(skills.listening) +
    normalizeCriterionBand(skills.reading) +
    normalizeCriterionBand(skills.writing) +
    normalizeCriterionBand(skills.speaking);
  return roundToNearestHalfBand(sum / 4);
}
