import { describe, expect, it } from 'vitest';
import { failureState, isFinalAttempt } from '../retry.js';
import {
  buildWritingEvaluationInput,
  buildWritingExaminerSystemPrompt,
  calculateCriteriaBand,
} from '@goprep/shared';

describe('Worker evaluation helpers', () => {
  it('computes overall band from 4 criteria in 0.5 steps', () => {
    expect(calculateCriteriaBand([6.5, 6.5, 6.0, 6.0])).toBe(6.5);
    expect(calculateCriteriaBand([7.0, 7.0, 6.5, 6.5])).toBe(7.0);
  });

  it('builds Uzbek-capable examiner prompt and structured input', () => {
    const sys = buildWritingExaminerSystemPrompt('uz');
    const input = buildWritingEvaluationInput({
      taskType: 'WRITING_T2',
      testType: 'ACADEMIC',
      promptText: 'Online university education...',
      essayText: 'Sample essay text',
      wordCount: 3,
    });
    expect(sys).toContain('Uzbek (Latin script)');
    expect(input).toContain('Word Count: 3');
  });

  it('only treats the last BullMQ attempt as final', () => {
    expect(isFinalAttempt(0, 3)).toBe(false);
    expect(isFinalAttempt(1, 3)).toBe(false);
    expect(isFinalAttempt(2, 3)).toBe(true);
    expect(isFinalAttempt(0, undefined)).toBe(true);
  });

  it('keeps intermediate failures QUEUED and marks only the final one FAILED', () => {
    const retrying = failureState({
      attemptsMade: 0,
      maxAttempts: 3,
      unrecoverable: false,
      message: '503',
    });
    expect(retrying.status).toBe('QUEUED');
    expect(retrying.final).toBe(false);
    expect(retrying.errorMessage).toContain('1/3');

    const last = failureState({
      attemptsMade: 2,
      maxAttempts: 3,
      unrecoverable: false,
      message: '503',
    });
    expect(last).toEqual({ status: 'FAILED', errorMessage: '503', final: true });

    const fatal = failureState({
      attemptsMade: 0,
      maxAttempts: 3,
      unrecoverable: true,
      message: 'gone',
    });
    expect(fatal.status).toBe('FAILED');
  });
});
