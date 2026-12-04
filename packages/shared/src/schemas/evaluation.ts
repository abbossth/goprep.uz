import { z } from 'zod';

export const LocaleSchema = z.enum(['uz', 'ru', 'en']);
export type AppLocale = z.infer<typeof LocaleSchema>;

export const TestTypeSchema = z.enum(['ACADEMIC', 'GENERAL_TRAINING']);
export type TestTypeValue = z.infer<typeof TestTypeSchema>;

export const HalfBandSchema = z
  .number()
  .min(0)
  .max(9)
  .refine((val) => Math.round(val * 2) === val * 2, {
    message: 'Band score must be in 0.5 increments between 0 and 9',
  });

export const CriterionFeedbackSchema = z.object({
  band: HalfBandSchema,
  strengths: z.array(z.string().min(1)).min(1),
  weaknesses: z.array(z.string().min(1)).min(1),
  evidenceQuotes: z.array(z.string().min(1)).min(1),
});

export const InlineCorrectionSchema = z.object({
  original: z.string().min(1),
  suggestion: z.string().min(1),
  explanation: z.string().min(1),
  explanationUz: z.string().min(1),
  category: z.enum(['grammar', 'vocabulary', 'coherence', 'task']),
});

export const BandBoostTipSchema = z.object({
  targetDelta: z.enum(['+0.5', '+1.0']),
  action: z.string().min(1),
  actionUz: z.string().min(1),
});

export const WritingEvaluationSchema = z.object({
  criteria: z.object({
    taskResponse: CriterionFeedbackSchema,
    coherenceCohesion: CriterionFeedbackSchema,
    lexicalResource: CriterionFeedbackSchema,
    grammaticalRange: CriterionFeedbackSchema,
  }),
  overallBand: HalfBandSchema,
  summary: z.string().min(1),
  summaryUz: z.string().min(1),
  inlineCorrections: z.array(InlineCorrectionSchema),
  improvedEssay: z.string().min(1),
  bandBoostTips: z.array(BandBoostTipSchema).min(1),
});
export type WritingEvaluationResult = z.infer<typeof WritingEvaluationSchema>;

export const TranscriptIssueSchema = z.object({
  excerpt: z.string().min(1),
  issueType: z.enum(['grammar', 'vocabulary', 'pronunciation', 'fluency']),
  suggestion: z.string().min(1),
  explanation: z.string().min(1),
});

export const SpeakingEvaluationSchema = z.object({
  transcript: z.string().min(1),
  fillerWordsCount: z.number().int().min(0),
  fillerWordsDetected: z.array(z.string()),
  speakingRateWpm: z.number().min(0),
  transcriptIssues: z.array(TranscriptIssueSchema),
  criteria: z.object({
    fluencyCoherence: CriterionFeedbackSchema,
    lexicalResource: CriterionFeedbackSchema,
    grammaticalRange: CriterionFeedbackSchema,
    pronunciation: CriterionFeedbackSchema,
  }),
  overallBand: HalfBandSchema,
  summary: z.string().min(1),
  tips: z.array(z.string().min(1)).min(1),
});
export type SpeakingEvaluationResult = z.infer<typeof SpeakingEvaluationSchema>;

export const TutorReplySchema = z.object({
  reply: z.string().min(1),
  followUpSuggestions: z.array(z.string()).max(3),
});
export type TutorReplyResult = z.infer<typeof TutorReplySchema>;

export const CreateWritingSubmissionSchema = z.object({
  taskType: z.enum(['WRITING_T1', 'WRITING_T2']),
  testType: TestTypeSchema.default('ACADEMIC'),
  promptText: z.string().min(10).max(4000),
  essayText: z.string().min(20).max(12000),
  durationSeconds: z.number().int().min(0).max(7200).default(0),
  feedbackLanguage: LocaleSchema.default('uz'),
  testId: z.string().optional(),
});
export type CreateWritingSubmissionInput = z.infer<typeof CreateWritingSubmissionSchema>;

/** Hard cap for a speaking recording: enforced by the signed upload URL, the API and the worker. */
export const MAX_AUDIO_UPLOAD_BYTES = 25 * 1024 * 1024;

export const PresignAudioUploadSchema = z.object({
  mimeType: z.enum(['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/mp4']),
  fileSizeBytes: z.number().int().min(100).max(MAX_AUDIO_UPLOAD_BYTES),
  durationSeconds: z.number().int().min(1).max(900),
});

export const CreateSpeakingSubmissionSchema = z.object({
  part: z.enum(['PART_1', 'PART_2', 'PART_3', 'FULL']),
  questionPrompt: z.string().min(5).max(4000),
  audioObjectKey: z.string().min(3).max(512),
  audioMimeType: z.enum(['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/mp4']),
  durationSeconds: z.number().int().min(1).max(900),
  feedbackLanguage: LocaleSchema.default('uz'),
  testId: z.string().optional(),
  groupId: z.string().max(64).optional(),
  partLabel: z.string().max(32).optional(),
});
export type CreateSpeakingSubmissionInput = z.infer<typeof CreateSpeakingSubmissionSchema>;
