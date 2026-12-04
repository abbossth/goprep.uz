import { describe, expect, it } from 'vitest';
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
});
