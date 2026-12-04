import { describe, expect, it } from 'vitest';
import {
  calculateCriteriaBand,
  calculateOverallIeltsBand,
  calculateWritingOverallBand,
  normalizeCriterionBand,
  roundToNearestHalfBand,
} from '../band/band.js';

describe('IELTS Band Score Rules', () => {
  it('rounds .25 up to .5 and .75 up to next whole band', () => {
    expect(roundToNearestHalfBand(6.25)).toBe(6.5);
    expect(roundToNearestHalfBand(6.75)).toBe(7.0);
    expect(roundToNearestHalfBand(6.1)).toBe(6.0);
    expect(roundToNearestHalfBand(6.125)).toBe(6.0);
    expect(roundToNearestHalfBand(6.625)).toBe(6.5);
    expect(roundToNearestHalfBand(6.375)).toBe(6.5);
    expect(roundToNearestHalfBand(8.75)).toBe(9.0);
  });

  it('clamps out-of-range scores between 0 and 9', () => {
    expect(normalizeCriterionBand(-1)).toBe(0);
    expect(normalizeCriterionBand(10)).toBe(9);
    expect(normalizeCriterionBand(6.74)).toBe(6.5);
  });

  it('calculates 4-criterion average band correctly', () => {
    expect(calculateCriteriaBand([6.0, 6.5, 6.0, 6.5])).toBe(6.5);
    expect(calculateCriteriaBand([6.5, 7.0, 7.0, 6.5])).toBe(7.0);
    expect(calculateCriteriaBand([6.0, 6.0, 6.5, 6.0])).toBe(6.0);
  });

  it('weights Writing Task 2 twice as much as Task 1', () => {
    // (5.0 + 2 * 6.5) / 3 = 18 / 3 = 6.0
    expect(calculateWritingOverallBand(5.0, 6.5)).toBe(6.0);
    // (6.0 + 2 * 7.0) / 3 = 20 / 3 = 6.666... -> 6.5
    expect(calculateWritingOverallBand(6.0, 7.0)).toBe(6.5);
    // (6.5 + 2 * 7.0) / 3 = 20.5 / 3 = 6.833... -> 7.0
    expect(calculateWritingOverallBand(6.5, 7.0)).toBe(7.0);
  });

  it('calculates overall IELTS band across 4 skills', () => {
    expect(
      calculateOverallIeltsBand({
        listening: 6.5,
        reading: 6.5,
        writing: 6.0,
        speaking: 6.0,
      }),
    ).toBe(6.5); // 25 / 4 = 6.25 -> 6.5

    expect(
      calculateOverallIeltsBand({
        listening: 7.5,
        reading: 7.0,
        writing: 6.5,
        speaking: 6.0,
      }),
    ).toBe(7.0); // 27 / 4 = 6.75 -> 7.0
  });
});
