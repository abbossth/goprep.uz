import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { PROMPT_VERSION } from '../prompts/v1/examiner.js';

export interface AiModelConfig {
  apiKey: string;
  scoringModel: string;
  scoringFallbackModel: string;
  fastModel: string;
  transcribeModel: string;
  ttsModel: string;
  ttsFallbackModel: string;
  liveModel: string;
  timeoutMs: number;
  maxRetries: number;
}

export interface AiUsageRecord {
  feature: string;
  model: string;
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  audioSeconds: number;
  estimatedCostUsd: number;
}

export type AiUsageLogger = (record: AiUsageRecord) => Promise<void> | void;

export interface StructuredCallOptions<T extends z.ZodTypeAny> {
  feature: string;
  systemInstruction: string;
  input:
    | string
    | Array<{
        type: 'user_input';
        content: Array<
          { type: 'text'; text: string } | { type: 'audio'; data: string; mime_type: string }
        >;
      }>;
  schema: T;
  modelTier?: 'scoring' | 'fast';
  userId?: string;
}

export interface TtsGenerateOptions {
  text: string;
  voice?: string;
  style?: string;
  feature?: string;
}

export interface TtsGenerateResult {
  audioBuffer: Buffer;
  mimeType: string;
  model: string;
}

export interface EphemeralLiveTokenResult {
  tokenName: string;
  model: string;
  expireTime: string;
}

export interface LiveTokenOptions {
  systemInstruction: string;
  /** Gemini prebuilt voice name, e.g. "Puck". */
  voice?: string;
  functionDeclarations?: Array<Record<string, unknown>>;
  /** Hard cap for the session; the token expires shortly after it. */
  maxSessionSeconds?: number;
}

export interface GenAiInteractionLike {
  output_text?: string | null;
  output_audio?: { data?: string; mime_type?: string } | null;
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
    total_thought_tokens?: number;
    total_tokens?: number;
  } | null;
}

/** Subset of the SDK's per-request options that AiService relies on. */
export interface GenAiRequestOptions {
  /** Aborts the underlying HTTP request so a timed-out call stops running (and billing). */
  signal?: AbortSignal;
}

export interface GenAiClientLike {
  interactions: {
    create(
      params: Record<string, unknown>,
      options?: GenAiRequestOptions,
    ): Promise<GenAiInteractionLike>;
  };
  authTokens: {
    create(params: Record<string, unknown>): Promise<{ name?: string }>;
  };
}

/** Raised when a model call exceeds `timeoutMs`; the underlying request is aborted. */
export class AiTimeoutError extends Error {
  constructor(model: string, timeoutMs: number) {
    super(`AI request to ${model} timed out after ${timeoutMs}ms`);
    this.name = 'AiTimeoutError';
  }
}

/** Raised without calling the API when a model's circuit breaker is open. */
export class AiCircuitOpenError extends Error {
  constructor(model: string) {
    super(`AI circuit breaker is OPEN for ${model}; skipping call`);
    this.name = 'AiCircuitOpenError';
  }
}

/** Billable output = visible output tokens + thinking tokens. */
function billableOutputTokens(usage: GenAiInteractionLike['usage']): number {
  return (usage?.total_output_tokens ?? 0) + (usage?.total_thought_tokens ?? 0);
}

class CircuitBreaker {
  private failures = 0;
  private openedAt: number | null = null;

  constructor(
    private readonly failureThreshold = 5,
    private readonly resetTimeoutMs = 30_000,
  ) {}

  canExecute(): boolean {
    if (this.openedAt === null) return true;
    if (Date.now() - this.openedAt >= this.resetTimeoutMs) {
      this.openedAt = null;
      this.failures = 0;
      return true;
    }
    return false;
  }

  recordSuccess(): void {
    this.failures = 0;
    this.openedAt = null;
  }

  recordFailure(): void {
    this.failures += 1;
    if (this.failures >= this.failureThreshold) {
      this.openedAt = Date.now();
    }
  }

  get state(): 'CLOSED' | 'OPEN' {
    return this.canExecute() ? 'CLOSED' : 'OPEN';
  }
}

export function loadAiConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): AiModelConfig {
  return {
    apiKey: env.GEMINI_API_KEY ?? '',
    scoringModel: env.GEMINI_MODEL_SCORING || 'gemini-3.5-flash',
    scoringFallbackModel: env.GEMINI_MODEL_FAST || 'gemini-3.5-flash-lite',
    fastModel: env.GEMINI_MODEL_FAST || 'gemini-3.5-flash-lite',
    transcribeModel: env.GEMINI_MODEL_TRANSCRIBE || 'gemini-3.5-transcribe',
    ttsModel: env.GEMINI_MODEL_TTS || 'gemini-3.8-flash-tts',
    ttsFallbackModel: env.GEMINI_MODEL_TTS_FALLBACK || 'gemini-3.8-flash-lite-tts',
    liveModel: env.GEMINI_MODEL_LIVE || 'gemini-3.8-live',
    // gemini-3.5-flash scores a full essay in ~20s; 120s leaves headroom without letting a hung
    // call hold a worker slot for minutes. (gemini-3.7/3.8-flash took >240s in testing.)
    timeoutMs: Number(env.GEMINI_TIMEOUT_MS || 120_000),
    maxRetries: Number(env.GEMINI_MAX_RETRIES || 2),
  };
}

/**
 * Rough cost estimator in USD per call for admin observability.
 */
export function estimateGeminiCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
  audioSeconds = 0,
): number {
  const isLite = model.includes('lite');
  const inputRatePer1M = isLite ? 0.1 : 0.3;
  const outputRatePer1M = isLite ? 0.4 : 2.5;
  const ttsPerSec = model.includes('tts') ? 0.00025 : 0;
  const cost =
    (inputTokens / 1_000_000) * inputRatePer1M +
    (outputTokens / 1_000_000) * outputRatePer1M +
    audioSeconds * ttsPerSec;
  return Number(cost.toFixed(6));
}

/**
 * AI_FAKE returns schema-valid fixtures at zero cost, for CI and local e2e only.
 * It is ignored on a Vercel production deployment so a stray env var can never
 * replace real scores with fixtures.
 */
export function isAiFakeEnabled(): boolean {
  return process.env.AI_FAKE === 'true' && process.env.VERCEL_ENV !== 'production';
}

export class AiService {
  private readonly client: GenAiClientLike;
  private readonly v1BetaClient: GenAiClientLike;
  /** Ephemeral tokens are only issued on v1alpha. */
  private readonly liveClient: GenAiClientLike;
  /** One breaker per model, so a failing primary model never blocks its fallback. */
  private readonly breakers = new Map<string, CircuitBreaker>();

  constructor(
    private readonly config: AiModelConfig = loadAiConfigFromEnv(),
    private readonly usageLogger?: AiUsageLogger,
    injectedClient?: GenAiClientLike,
  ) {
    if (injectedClient) {
      this.client = injectedClient;
      this.v1BetaClient = injectedClient;
      this.liveClient = injectedClient;
    } else {
      const sdkClient = new GoogleGenAI({ apiKey: this.config.apiKey });
      const betaClient = new GoogleGenAI({
        apiKey: this.config.apiKey,
        httpOptions: { apiVersion: 'v1beta' },
      });
      this.client = sdkClient as unknown as GenAiClientLike;
      this.v1BetaClient = betaClient as unknown as GenAiClientLike;
      this.liveClient = new GoogleGenAI({
        apiKey: this.config.apiKey,
        httpOptions: { apiVersion: 'v1alpha' },
      }) as unknown as GenAiClientLike;
    }
  }

  getModelConfig(): AiModelConfig {
    return { ...this.config };
  }

  getCircuitState(model: string = this.config.scoringModel): 'CLOSED' | 'OPEN' {
    return this.breakerFor(model).state;
  }

  private breakerFor(model: string): CircuitBreaker {
    let breaker = this.breakers.get(model);
    if (!breaker) {
      breaker = new CircuitBreaker();
      this.breakers.set(model, breaker);
    }
    return breaker;
  }

  async generateStructured<T extends z.ZodTypeAny>(
    options: StructuredCallOptions<T> & { requestId?: string },
  ): Promise<{ data: z.infer<T>; model: string; promptVersion: string; usage: AiUsageRecord }> {
    if (isAiFakeEnabled()) {
      const fakeData = buildFakeStructuredPayload(options.feature);
      const validated = options.schema.parse(fakeData);
      const usage: AiUsageRecord = {
        feature: options.feature,
        model: 'ai-fake-fixture',
        promptVersion: PROMPT_VERSION,
        inputTokens: 100,
        outputTokens: 150,
        audioSeconds: 0,
        estimatedCostUsd: 0,
      };
      await this.usageLogger?.(usage);
      return {
        data: validated,
        model: 'ai-fake-fixture',
        promptVersion: PROMPT_VERSION,
        usage,
      };
    }

    const primaryModel =
      options.modelTier === 'fast' ? this.config.fastModel : this.config.scoringModel;
    const candidateModels =
      options.modelTier === 'fast'
        ? [primaryModel]
        : [primaryModel, this.config.scoringFallbackModel];

    const jsonSchema = z.toJSONSchema(options.schema);

    let lastError: unknown;
    for (const model of candidateModels) {
      const breaker = this.breakerFor(model);
      if (!breaker.canExecute()) {
        lastError = new AiCircuitOpenError(model);
        continue; // Try the next (fallback) model instead of failing outright
      }

      // Per architecture rule 4: on invalid structured output, retry once before failing/falling back.
      for (let parseAttempt = 0; parseAttempt < 2; parseAttempt += 1) {
        try {
          const interaction = await this.callWithRetry(() =>
            this.withTimeout(model, (requestOptions) =>
              this.client.interactions.create(
                {
                  model,
                  system_instruction: options.systemInstruction,
                  input: options.input,
                  store: false,
                  response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                    schema: jsonSchema,
                  },
                },
                requestOptions,
              ),
            ),
          );

          const rawText = interaction.output_text ?? '';
          const parsedJson = JSON.parse(rawText);
          const validated = options.schema.parse(parsedJson);

          const inputTokens = interaction.usage?.total_input_tokens ?? 0;
          const outputTokens = billableOutputTokens(interaction.usage);
          const usage: AiUsageRecord = {
            feature: options.feature,
            model,
            promptVersion: PROMPT_VERSION,
            inputTokens,
            outputTokens,
            audioSeconds: 0,
            estimatedCostUsd: estimateGeminiCostUsd(model, inputTokens, outputTokens),
          };
          await this.usageLogger?.(usage);
          breaker.recordSuccess();

          return {
            data: validated,
            model,
            promptVersion: PROMPT_VERSION,
            usage,
          };
        } catch (err) {
          lastError = err;
          const isParseOrZod = err instanceof SyntaxError || err instanceof z.ZodError;
          if (!isParseOrZod) {
            breaker.recordFailure();
            break; // Network/API error or timeout: break parse loop and try fallback model
          }
          // Invalid structured JSON/Zod: retry once on same model; if second attempt fails, try fallback
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error('AI structured generation failed');
  }

  async generateSpeech(options: TtsGenerateOptions): Promise<TtsGenerateResult> {
    if (isAiFakeEnabled()) {
      // Minimal valid 44-byte silent PCM WAV header for CI/e2e audio playback
      const wavHeader = Buffer.from(
        'UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=',
        'base64',
      );
      return {
        audioBuffer: wavHeader,
        mimeType: 'audio/wav',
        model: 'ai-fake-tts',
      };
    }

    const models = [this.config.ttsModel, this.config.ttsFallbackModel];
    let lastError: unknown;

    for (const model of models) {
      const breaker = this.breakerFor(model);
      if (!breaker.canExecute()) {
        lastError = new AiCircuitOpenError(model);
        continue;
      }
      try {
        const interaction = await this.callWithRetry(() =>
          this.withTimeout(model, (requestOptions) =>
            this.v1BetaClient.interactions.create(
              {
                model,
                store: false,
                input: [
                  {
                    type: 'user_input',
                    content: [
                      {
                        type: 'text',
                        text: options.text,
                        annotations: options.style
                          ? [{ type: 'speech_metadata', style: options.style }]
                          : undefined,
                      },
                    ],
                  },
                ],
                response_format: { type: 'audio' },
                generation_config: {
                  speech_config: [{ voice: options.voice ?? 'Kore' }],
                },
              },
              requestOptions,
            ),
          ),
        );

        const base64Audio = interaction.output_audio?.data;
        if (!base64Audio) {
          throw new Error(`TTS model ${model} returned empty audio`);
        }

        const audioBuffer = Buffer.from(base64Audio, 'base64');
        const mimeType = interaction.output_audio?.mime_type ?? 'audio/wav';
        const approxAudioSec = Math.max(1, Math.round(options.text.length / 14));

        await this.usageLogger?.({
          feature: options.feature ?? 'TTS',
          model,
          promptVersion: PROMPT_VERSION,
          inputTokens: interaction.usage?.total_input_tokens ?? 0,
          outputTokens: billableOutputTokens(interaction.usage),
          audioSeconds: approxAudioSec,
          estimatedCostUsd: estimateGeminiCostUsd(model, 0, 0, approxAudioSec),
        });

        breaker.recordSuccess();
        return { audioBuffer, mimeType, model };
      } catch (err) {
        breaker.recordFailure();
        lastError = err;
      }
    }

    throw lastError instanceof Error ? lastError : new Error('TTS generation failed');
  }

  /**
   * Mints a single-use Live API ephemeral token so the browser talks to Gemini directly
   * without ever seeing the API key. The whole session config (prompt, voice, tools) is
   * locked into the token, so a client cannot reuse it as a general-purpose model.
   */
  async createLiveEphemeralToken(
    options: LiveTokenOptions | string,
  ): Promise<EphemeralLiveTokenResult> {
    const opts: LiveTokenOptions =
      typeof options === 'string' ? { systemInstruction: options } : options;
    const sessionSeconds = opts.maxSessionSeconds ?? 30 * 60;
    // A little slack after the session cap so the closing line is not cut mid-word.
    const expireTime = new Date(Date.now() + (sessionSeconds + 30) * 1000).toISOString();
    const newSessionExpireTime = new Date(Date.now() + 60 * 1000).toISOString();
    const config: Record<string, unknown> = {
      responseModalities: ['AUDIO'],
      // Higher than the default so the tutor's wording stays varied over a long call.
      temperature: 1.0,
      // Reply soon after the student stops, like a real conversation, but not so soon that a
      // learner's thinking pause gets cut off.
      realtimeInputConfig: {
        automaticActivityDetection: {
          silenceDurationMs: 700,
          // Faint, distant speech should not count as the student starting to talk.
          startOfSpeechSensitivity: 'START_SENSITIVITY_LOW',
        },
      },
      systemInstruction: { parts: [{ text: opts.systemInstruction }] },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      ...(opts.voice
        ? { speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: opts.voice } } } }
        : {}),
      ...(opts.functionDeclarations?.length
        ? { tools: [{ functionDeclarations: opts.functionDeclarations }] }
        : {}),
    };
    const token = await this.liveClient.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: { model: this.config.liveModel, config },
      },
    });

    if (!token.name) {
      throw new Error('Failed to create Gemini Live ephemeral token');
    }

    return {
      tokenName: token.name,
      model: this.config.liveModel,
      expireTime,
    };
  }

  private async callWithRetry<R>(fn: () => Promise<R>): Promise<R> {
    let attempt = 0;
    while (true) {
      try {
        return await fn();
      } catch (err) {
        if (attempt >= this.config.maxRetries || !this.isTransientError(err)) {
          throw err;
        }
        const baseDelay = 400 * Math.pow(2, attempt);
        const jitter = Math.floor(Math.random() * 250);
        await new Promise((resolve) => setTimeout(resolve, baseDelay + jitter));
        attempt += 1;
      }
    }
  }

  private isTransientError(err: unknown): boolean {
    if (err instanceof SyntaxError || err instanceof z.ZodError) return false;
    // A timeout already cost `timeoutMs`; retrying the same slow model would multiply the wait.
    // Fall through to the fallback model instead.
    if (err instanceof AiTimeoutError || err instanceof AiCircuitOpenError) return false;
    const status = (err as { status?: unknown } | null)?.status;
    if (typeof status === 'number') {
      return status === 429 || status >= 500;
    }
    const message = err instanceof Error ? err.message.toLowerCase() : '';
    return (
      message.includes('429') ||
      message.includes('503') ||
      message.includes('500') ||
      message.includes('econnreset') ||
      message.includes('network')
    );
  }

  /**
   * Runs one model call with a hard deadline. On timeout the request is aborted through
   * its AbortSignal, so it does not keep running (and being billed) in the background.
   */
  private async withTimeout<R>(
    model: string,
    call: (requestOptions: GenAiRequestOptions) => Promise<R>,
  ): Promise<R> {
    const timeoutMs = this.config.timeoutMs;
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        call({ signal: controller.signal }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new AiTimeoutError(model, timeoutMs));
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}

function buildFakeStructuredPayload(feature: string): unknown {
  if (feature === 'SPEAKING') {
    return {
      transcript:
        'Well, um, I prefer studying in the morning because my mind is fresh and I can focus better.',
      fillerWordsCount: 1,
      fillerWordsDetected: ['um'],
      speakingRateWpm: 128,
      transcriptIssues: [
        {
          excerpt: 'Well, um, I prefer studying',
          issueType: 'fluency',
          suggestion: 'Actually, I much prefer studying',
          explanation: 'Avoid filler hesitation at the start of an answer.',
        },
      ],
      criteria: {
        fluencyCoherence: {
          band: 6.5,
          strengths: ['Natural pacing with clear linking'],
          weaknesses: ['Occasional hesitation marker'],
          evidenceQuotes: ['because my mind is fresh'],
        },
        lexicalResource: {
          band: 6.5,
          strengths: ['Appropriate everyday collocations'],
          weaknesses: ['Could include more idiomatic range'],
          evidenceQuotes: ['focus better'],
        },
        grammaticalRange: {
          band: 6.5,
          strengths: ['Accurate complex clause'],
          weaknesses: ['Limited variety of tenses in short clip'],
          evidenceQuotes: ['because my mind is fresh and I can focus better'],
        },
        pronunciation: {
          band: 6.5,
          strengths: ['Clear word stress'],
          weaknesses: ['Slightly flat intonation on final clause'],
          evidenceQuotes: ['prefer studying in the morning'],
        },
      },
      overallBand: 6.5,
      summary: 'Clear and coherent Band 6.5 speaking response.',
      tips: ['Replace hesitation fillers with short natural discourse markers.'],
    };
  }

  if (feature === 'TUTOR_CHAT') {
    return {
      reply:
        'Salom! Writing Task 2 da Coherence & Cohesion balini oshirish uchun har bir abzatsni aniq topic sentence bilan boshlang va fikrlarni misollar bilan bog‘lang.',
      followUpSuggestions: [
        'Menga Band 7.5 kirish qismi namunasini ko‘rsat',
        'Oxirgi inshomdagi xatolarni tushuntir',
      ],
    };
  }

  return {
    criteria: {
      taskResponse: {
        band: 6.5,
        strengths: ['Addresses the prompt directly with a clear position'],
        weaknesses: ['Second supporting argument could be developed further'],
        evidenceQuotes: ['Online university education offers flexibility for students'],
      },
      coherenceCohesion: {
        band: 6.5,
        strengths: ['Logical paragraphing and clear progression'],
        weaknesses: ['Repetitive transition phrases'],
        evidenceQuotes: ['Online university education'],
      },
      lexicalResource: {
        band: 6.0,
        strengths: ['Relevant academic vocabulary'],
        weaknesses: ['Some word repetition across paragraphs'],
        evidenceQuotes: ['flexibility for students across Uzbekistan'],
      },
      grammaticalRange: {
        band: 6.5,
        strengths: ['Accurate complex sentence structures'],
        weaknesses: ['Minor article and punctuation slips'],
        evidenceQuotes: ['offers flexibility for students'],
      },
    },
    overallBand: 6.5,
    summary: 'Solid Band 6.5 essay with clear structure and room for richer lexis.',
    summaryUz:
      'Tuzilishi aniq Band 6.5 darajadagi insho; lug‘at boyligini oshirish bilan 7.0+ ga chiqish mumkin.',
    inlineCorrections: [
      {
        original: 'Online university education offers flexibility',
        suggestion: 'Remote higher education provides considerable flexibility',
        explanation: 'Use stronger academic collocations to raise Lexical Resource.',
        explanationUz:
          'Lexical Resource balini oshirish uchun akademik kollokatsiyadan foydalaning.',
        category: 'vocabulary',
      },
    ],
    improvedEssay:
      'Remote higher education provides considerable flexibility for learners residing in regional cities across Uzbekistan, enabling them to pursue accredited degrees without incurring relocation expenses.',
    bandBoostTips: [
      {
        targetDelta: '+0.5',
        action: 'Include one concrete, specific example in each body paragraph.',
        actionUz: 'Har bir asosiy abzatsga bitta aniq hayotiy misol qo‘shing.',
      },
      {
        targetDelta: '+1.0',
        action: 'Vary sentence openings and replace repeated nouns with synonyms.',
        actionUz:
          'Gap boshlanishlarini xilma-xil qiling va takroriy so‘zlarni sinonimlar bilan almashtiring.',
      },
    ],
  };
}

export type GeminiKeyCheck = { ok: true } | { ok: false; reason: 'invalid' | 'unreachable' };

/**
 * Checks a Gemini API key with one free metadata request (list one model). The key travels in
 * a header, never in the URL, so it does not end up in proxy or access logs.
 */
export async function verifyGeminiApiKey(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GeminiKeyCheck> {
  try {
    const res = await fetchImpl(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
      { headers: { 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(10_000) },
    );
    if (res.ok) return { ok: true };
    return res.status >= 500
      ? { ok: false, reason: 'unreachable' }
      : { ok: false, reason: 'invalid' };
  } catch {
    return { ok: false, reason: 'unreachable' };
  }
}
