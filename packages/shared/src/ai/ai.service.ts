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

export class AiService {
  private readonly client: GenAiClientLike;
  private readonly v1BetaClient: GenAiClientLike;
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
    } else {
      const sdkClient = new GoogleGenAI({ apiKey: this.config.apiKey });
      const betaClient = new GoogleGenAI({
        apiKey: this.config.apiKey,
        httpOptions: { apiVersion: 'v1beta' },
      });
      this.client = sdkClient as unknown as GenAiClientLike;
      this.v1BetaClient = betaClient as unknown as GenAiClientLike;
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
    options: StructuredCallOptions<T>,
  ): Promise<{ data: z.infer<T>; model: string; promptVersion: string; usage: AiUsageRecord }> {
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
   * Mints a short-lived Live API ephemeral token (Phase 3) so the browser connects directly.
   */
  async createLiveEphemeralToken(systemInstruction: string): Promise<EphemeralLiveTokenResult> {
    const expireTime = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const newSessionExpireTime = new Date(Date.now() + 60 * 1000).toISOString();
    const token = await this.v1BetaClient.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: this.config.liveModel,
          config: {
            sessionResumption: {},
            responseModalities: ['AUDIO'],
            systemInstruction: { parts: [{ text: systemInstruction }] },
          },
        },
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
