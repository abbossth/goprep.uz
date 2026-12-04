# @goprep/shared

Shared domain logic, schemas, prompts, and Gemini AI abstraction for GoPrep.uz.

## Modules

- `src/band/band.ts` — Official IELTS band rounding (`.25 -> .5`, `.75 -> +1.0`), 4-criteria averaging, and Writing Task 2 2x weighting.
- `src/quota/quota.ts` — Weekly/period quota checks and remaining allowance calculation.
- `src/schemas/evaluation.ts` — Strict Zod schemas for Writing/Speaking evaluations, Tutor replies, and submission payloads.
- `src/prompts/v1/examiner.ts` — Versioned (`v1.0.0`) IELTS examiner and Uzbek tutor prompt templates with band 5 / 6.5 / 8 calibration placeholders.
- `src/ai/ai.service.ts` — Provider-agnostic `AiService` wrapping `@google/genai` with timeouts, exponential backoff + jitter, circuit breaker, model fallback, structured output retry, TTS, and ephemeral Live API tokens.

## Tests

```bash
pnpm --filter @goprep/shared test
```
