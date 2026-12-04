import { describe, expect, it, vi } from 'vitest';
import {
  AiService,
  isAiFakeEnabled,
  loadAiConfigFromEnv,
  type GenAiClientLike,
} from '../ai/ai.service.js';
import { WritingEvaluationSchema } from '../schemas/evaluation.js';
import {
  buildUstozLivePrompt,
  setMoodToolDeclaration,
  USTOZ_VOICES,
} from '../prompts/v1/ustoz-live.js';

const VALID_WRITING_PAYLOAD = {
  criteria: {
    taskResponse: {
      band: 6.5,
      strengths: ['Clear position throughout'],
      weaknesses: ['Second body paragraph needs deeper support'],
      evidenceQuotes: ['While remote work increases flexibility, it can reduce team cohesion.'],
    },
    coherenceCohesion: {
      band: 6.5,
      strengths: ['Logical paragraph progression'],
      weaknesses: ['Overuse of "Moreover"'],
      evidenceQuotes: ['Moreover, employees save commuting time.'],
    },
    lexicalResource: {
      band: 6.0,
      strengths: ['Accurate topic vocabulary'],
      weaknesses: ['Repetition of "important"'],
      evidenceQuotes: ['It is very important for companies'],
    },
    grammaticalRange: {
      band: 6.0,
      strengths: ['Correct complex sentences'],
      weaknesses: ['Article omission before singular countable nouns'],
      evidenceQuotes: ['Remote worker can manage schedule better.'],
    },
  },
  overallBand: 6.5,
  summary: 'A solid Band 6.5 response with clear structure and minor grammar slips.',
  summaryUz: 'Aniq tuzilishga ega 6.5 darajadagi insho, ayrim grammatik xatolar mavjud.',
  inlineCorrections: [
    {
      original: 'Remote worker can manage schedule better.',
      suggestion: 'A remote worker can manage their schedule more effectively.',
      explanation: 'Add indefinite article "A" and determiner "their".',
      explanationUz: '"A" artikli va "their" egalik olmoshini qo‘shing.',
      category: 'grammar' as const,
    },
  ],
  improvedEssay: 'Improved essay version...',
  bandBoostTips: [
    {
      targetDelta: '+0.5' as const,
      action: 'Expand the second body paragraph with a concrete workplace example.',
      actionUz: 'Ikkinchi asosiy abzatsni aniq ish joyi misoli bilan kengaytiring.',
    },
  ],
};

describe('AiService', () => {
  it('retries once on invalid JSON and succeeds with usage logging', async () => {
    const createMock = vi
      .fn()
      .mockResolvedValueOnce({ output_text: '{invalid json' })
      .mockResolvedValueOnce({
        output_text: JSON.stringify(VALID_WRITING_PAYLOAD),
        usage: { total_input_tokens: 500, total_output_tokens: 300 },
      });

    const mockClient: GenAiClientLike = {
      interactions: { create: createMock },
      authTokens: { create: vi.fn() },
    };

    const usageSpy = vi.fn();
    const service = new AiService(
      loadAiConfigFromEnv({ GEMINI_API_KEY: 'test-key' }),
      usageSpy,
      mockClient,
    );

    const res = await service.generateStructured({
      feature: 'WRITING_CHECK',
      systemInstruction: 'Grade strictly',
      input: 'Essay text',
      schema: WritingEvaluationSchema,
    });

    expect(res.data.overallBand).toBe(6.5);
    expect(res.model).toBe('gemini-3.5-flash');
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(usageSpy).toHaveBeenCalledTimes(1);
  });

  it('falls back to scoringFallbackModel when primary model fails with network error', async () => {
    const createMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('503 Service Unavailable'))
      .mockResolvedValueOnce({
        output_text: JSON.stringify(VALID_WRITING_PAYLOAD),
        usage: { total_input_tokens: 400, total_output_tokens: 200 },
      });

    const mockClient: GenAiClientLike = {
      interactions: { create: createMock },
      authTokens: { create: vi.fn() },
    };

    const service = new AiService(
      { ...loadAiConfigFromEnv({ GEMINI_API_KEY: 'test-key' }), maxRetries: 0 },
      undefined,
      mockClient,
    );

    const res = await service.generateStructured({
      feature: 'WRITING_CHECK',
      systemInstruction: 'Grade strictly',
      input: 'Essay text',
      schema: WritingEvaluationSchema,
    });

    expect(res.model).toBe('gemini-3.5-flash-lite');
    expect(res.data.criteria.taskResponse.band).toBe(6.5);
  });

  it('generates TTS audio and falls back on error', async () => {
    const audioB64 = Buffer.from('RIFF_FAKE_WAV').toString('base64');
    const createMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('429 rate limit'))
      .mockResolvedValueOnce({
        output_audio: { data: audioB64, mime_type: 'audio/wav' },
      });

    const mockClient: GenAiClientLike = {
      interactions: { create: createMock },
      authTokens: { create: vi.fn() },
    };

    const service = new AiService(
      { ...loadAiConfigFromEnv({ GEMINI_API_KEY: 'test-key' }), maxRetries: 0 },
      undefined,
      mockClient,
    );

    const tts = await service.generateSpeech({ text: 'Salom!', style: 'friendly' });
    expect(tts.model).toBe('gemini-3.8-flash-lite-tts');
    expect(tts.audioBuffer.toString()).toBe('RIFF_FAKE_WAV');
  });

  it('mints ephemeral Live API token without exposing API key', async () => {
    const authCreate = vi.fn().mockResolvedValue({ name: 'auth_tokens/ephemeral_123' });
    const mockClient: GenAiClientLike = {
      interactions: { create: vi.fn() },
      authTokens: { create: authCreate },
    };

    const service = new AiService(
      loadAiConfigFromEnv({ GEMINI_API_KEY: 'secret' }),
      undefined,
      mockClient,
    );
    const token = await service.createLiveEphemeralToken('You are an IELTS examiner');

    expect(token.tokenName).toBe('auth_tokens/ephemeral_123');
    expect(token.model).toBe('gemini-3.8-live');
  });

  it('locks voice, prompt and mood tool into the Live token', async () => {
    const authCreate = vi.fn().mockResolvedValue({ name: 'auth_tokens/voice' });
    const service = new AiService(
      loadAiConfigFromEnv({ GEMINI_API_KEY: 'test-key-7f3a9c' }),
      undefined,
      {
        interactions: { create: vi.fn() },
        authTokens: { create: authCreate },
      },
    );
    const prompt = buildUstozLivePrompt({ locale: 'uz', persona: 'hot_tempered' });
    await service.createLiveEphemeralToken({
      systemInstruction: prompt,
      voice: USTOZ_VOICES.hot_tempered,
      functionDeclarations: [setMoodToolDeclaration()],
      maxSessionSeconds: 300,
    });

    interface LiveConfig {
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: string } } };
      tools: Array<{ functionDeclarations: Array<{ name: string }> }>;
      systemInstruction: { parts: Array<{ text: string }> };
    }
    const sent = authCreate.mock.calls[0]![0] as {
      config: { uses: number; expireTime: string; liveConnectConstraints: { config: LiveConfig } };
    };
    const live = sent.config.liveConnectConstraints.config;
    expect(sent.config.uses).toBe(1);
    expect(Date.parse(sent.config.expireTime) - Date.now()).toBeLessThan(340_000);
    expect(live.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Algenib');
    expect(live.tools[0]!.functionDeclarations[0]!.name).toBe('set_mood');
    expect(live.systemInstruction.parts[0]!.text).toContain('no swear words');
    expect(JSON.stringify(sent)).not.toContain('test-key-7f3a9c');
  });

  it('aborts a timed-out request and falls back without retrying the slow model', async () => {
    const signals: AbortSignal[] = [];
    const createMock = vi
      .fn()
      .mockImplementationOnce((_params: unknown, options?: { signal?: AbortSignal }) => {
        if (options?.signal) signals.push(options.signal);
        return new Promise(() => undefined); // never resolves: simulates a hung model
      })
      .mockResolvedValueOnce({
        output_text: JSON.stringify(VALID_WRITING_PAYLOAD),
        usage: { total_input_tokens: 100, total_output_tokens: 50, total_thought_tokens: 25 },
      });

    const service = new AiService(
      { ...loadAiConfigFromEnv({ GEMINI_API_KEY: 'test-key' }), timeoutMs: 20, maxRetries: 2 },
      undefined,
      { interactions: { create: createMock }, authTokens: { create: vi.fn() } },
    );

    const res = await service.generateStructured({
      feature: 'WRITING_CHECK',
      systemInstruction: 'Grade strictly',
      input: 'Essay text',
      schema: WritingEvaluationSchema,
    });

    expect(res.model).toBe('gemini-3.5-flash-lite');
    expect(createMock).toHaveBeenCalledTimes(2); // no same-model retries after a timeout
    expect(signals[0]?.aborted).toBe(true); // the hung request was actually cancelled
    expect(res.usage.outputTokens).toBe(75); // thinking tokens are billed as output
  });

  it('keeps the fallback model usable when the primary model circuit is open', async () => {
    const createMock = vi.fn((params: Record<string, unknown>) =>
      params.model === 'gemini-3.5-flash'
        ? Promise.reject(Object.assign(new Error('Service Unavailable'), { status: 503 }))
        : Promise.resolve({ output_text: JSON.stringify(VALID_WRITING_PAYLOAD) }),
    );

    const service = new AiService(
      { ...loadAiConfigFromEnv({ GEMINI_API_KEY: 'test-key' }), maxRetries: 0 },
      undefined,
      { interactions: { create: createMock }, authTokens: { create: vi.fn() } },
    );

    const call = () =>
      service.generateStructured({
        feature: 'WRITING_CHECK',
        systemInstruction: 'Grade strictly',
        input: 'Essay text',
        schema: WritingEvaluationSchema,
      });

    for (let i = 0; i < 6; i += 1) {
      expect((await call()).model).toBe('gemini-3.5-flash-lite');
    }
    expect(service.getCircuitState('gemini-3.5-flash')).toBe('OPEN');
    expect(service.getCircuitState('gemini-3.5-flash-lite')).toBe('CLOSED');
    // Once open, the primary is skipped entirely: 5 failing primary calls + 6 fallback calls.
    expect(createMock).toHaveBeenCalledTimes(11);
  });

  it('returns deterministic fixtures with zero cost when AI_FAKE=true', async () => {
    const prev = process.env.AI_FAKE;
    process.env.AI_FAKE = 'true';
    try {
      const createMock = vi.fn();
      const service = new AiService(loadAiConfigFromEnv({ GEMINI_API_KEY: 'unused' }), undefined, {
        interactions: { create: createMock },
        authTokens: { create: vi.fn() },
      });

      const writing = await service.generateStructured({
        feature: 'WRITING_T2',
        systemInstruction: 'Grade',
        input: 'Essay',
        schema: WritingEvaluationSchema,
      });
      expect(writing.model).toBe('ai-fake-fixture');
      expect(writing.usage.estimatedCostUsd).toBe(0);
      expect(writing.data.overallBand).toBe(6.5);

      const tts = await service.generateSpeech({ text: 'Hello' });
      expect(tts.model).toBe('ai-fake-tts');
      expect(tts.mimeType).toBe('audio/wav');
      expect(createMock).not.toHaveBeenCalled();
    } finally {
      if (prev === undefined) delete process.env.AI_FAKE;
      else process.env.AI_FAKE = prev;
    }
  });

  it('ignores AI_FAKE on a Vercel production deployment', () => {
    const prevFake = process.env.AI_FAKE;
    const prevEnv = process.env.VERCEL_ENV;
    try {
      process.env.AI_FAKE = 'true';
      delete process.env.VERCEL_ENV;
      expect(isAiFakeEnabled()).toBe(true);
      process.env.VERCEL_ENV = 'preview';
      expect(isAiFakeEnabled()).toBe(true);
      process.env.VERCEL_ENV = 'production';
      expect(isAiFakeEnabled()).toBe(false);
    } finally {
      if (prevFake === undefined) delete process.env.AI_FAKE;
      else process.env.AI_FAKE = prevFake;
      if (prevEnv === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = prevEnv;
    }
  });
});
