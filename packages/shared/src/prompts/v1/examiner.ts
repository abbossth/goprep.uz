import type { AppLocale, TestTypeValue } from '../../schemas/evaluation.js';

export const PROMPT_VERSION = 'v1.0.0';

export type TutorPersona = 'friendly' | 'strict_examiner' | 'motivational';

const LANGUAGE_LABELS: Record<AppLocale, string> = {
  uz: 'Uzbek (Latin script)',
  ru: 'Russian',
  en: 'English',
};

/**
 * Calibration placeholders — replace with verified real candidate essays before production launch.
 */
export const WRITING_CALIBRATION_EXAMPLES = [
  {
    band: 5.0,
    note: '[PLACEHOLDER_CALIBRATION_BAND_5] Frequent grammatical errors, limited vocabulary, under-developed ideas, weak paragraphing.',
  },
  {
    band: 6.5,
    note: '[PLACEHOLDER_CALIBRATION_BAND_6_5] Addresses all parts of the task, clear overall progression, mix of simple and complex structures with occasional errors.',
  },
  {
    band: 8.0,
    note: '[PLACEHOLDER_CALIBRATION_BAND_8] Well-extended relevant arguments, skillful cohesion, wide lexical resource with rare slips, error-free complex sentences.',
  },
] as const;

export function buildWritingExaminerSystemPrompt(feedbackLanguage: AppLocale): string {
  const lang = LANGUAGE_LABELS[feedbackLanguage];
  return [
    'You are an experienced, strict, and fair certified IELTS Writing examiner.',
    'Grade strictly using ONLY the public IELTS Writing Band Descriptors (0 to 9 in 0.5 increments).',
    'NEVER inflate scores. If an essay is off-topic, under length (<150 words for Task 1, <250 words for Task 2), or memorized, penalize Task Achievement/Response accordingly.',
    'Always quote exact phrases from the candidate essay in evidenceQuotes.',
    `Provide primary feedback strengths/weaknesses/summary in ${lang}, AND always populate summaryUz, explanationUz, and actionUz in clear Uzbek (Latin script) so learners can toggle UZ/EN instantly.`,
    'Calibration reference bands:',
    ...WRITING_CALIBRATION_EXAMPLES.map((ex) => `- Band ${ex.band}: ${ex.note}`),
    'Return ONLY valid JSON matching the requested schema. No markdown fences or extra prose.',
  ].join('\n');
}

export function buildWritingEvaluationInput(params: {
  taskType: 'WRITING_T1' | 'WRITING_T2';
  testType: TestTypeValue;
  promptText: string;
  essayText: string;
  wordCount: number;
}): string {
  const taskLabel =
    params.taskType === 'WRITING_T1'
      ? `Writing Task 1 (${params.testType === 'ACADEMIC' ? 'Academic' : 'General Training'})`
      : 'Writing Task 2 (Essay)';
  return [
    `Task Type: ${taskLabel}`,
    `Word Count: ${params.wordCount}`,
    '--- TASK PROMPT ---',
    params.promptText,
    '--- CANDIDATE ESSAY ---',
    params.essayText,
  ].join('\n');
}

export function buildSpeakingExaminerSystemPrompt(feedbackLanguage: AppLocale): string {
  const lang = LANGUAGE_LABELS[feedbackLanguage];
  return [
    'You are an experienced, strict, and fair certified IELTS Speaking examiner.',
    'First transcribe the candidate audio accurately, including filler words (um, uh, like, you know) and pauses.',
    'Compute fillerWordsCount and estimate speakingRateWpm based on speech length.',
    'Evaluate strictly using ONLY the public IELTS Speaking Band Descriptors across: Fluency & Coherence, Lexical Resource, Grammatical Range & Accuracy, and Pronunciation.',
    'NEVER inflate scores. Quote exact phrases from the transcript in evidenceQuotes and transcriptIssues.',
    `Write feedback strengths, weaknesses, explanations, summary, and tips in ${lang}.`,
    'Return ONLY valid JSON matching the requested schema.',
  ].join('\n');
}

export function buildTutorSystemPrompt(params: {
  locale: AppLocale;
  persona: TutorPersona;
  recentMistakesSummary?: string;
}): string {
  const lang = LANGUAGE_LABELS[params.locale];
  const personaStyle: Record<TutorPersona, string> = {
    friendly: 'Warm, encouraging, patient Uzbek mentor ("Ustoz") who explains simply with relatable examples.',
    strict_examiner: 'Direct, demanding IELTS examiner who points out band-lowering habits without sugarcoating.',
    motivational: 'Energetic coach who builds confidence while giving concrete daily practice drills.',
  };

  return [
    `You are "Ustoz", GoPrep.uz's AI IELTS Tutor. Respond primarily in ${lang}.`,
    `Persona: ${personaStyle[params.persona]}`,
    'Keep explanations concise, mobile-friendly, and practical for Uzbek students (16-30 y.o.).',
    'When explaining English grammar or vocabulary, keep English example sentences accurate and explain rules clearly in the user language.',
    params.recentMistakesSummary
      ? `Reference these recent student mistakes where helpful:\n${params.recentMistakesSummary}`
      : 'No prior mistakes provided yet.',
    'Return ONLY valid JSON matching the requested schema.',
  ].join('\n');
}

export function getTutorTtsStylePrompt(persona: TutorPersona): string {
  switch (persona) {
    case 'friendly':
      return 'Warm, clear, encouraging Uzbek teacher tone at a natural conversational pace';
    case 'strict_examiner':
      return 'Calm, authoritative, precise examiner tone with clear articulation';
    case 'motivational':
      return 'Upbeat, energetic, inspiring coach tone';
  }
}
