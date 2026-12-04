# GoPrep.uz — AI-Powered IELTS Preparation Platform

GoPrep.uz is a production-grade, mobile-first IELTS preparation platform built for students in Uzbekistan (Uzbek Latin default, Russian, and English UI; exam content in English).

> **Legal Notice:** IELTS® is a registered trademark of British Council, IDP and Cambridge University Press & Assessment. GoPrep.uz is not affiliated with or endorsed by them. All test content in this repository is original sample content.

## Architecture

- `apps/web` — Next.js 16 (App Router, RSC, Tailwind CSS, `next-intl`, Better Auth)
- `apps/api` — NestJS 12 REST + Socket.IO WebSocket gateway, Swagger OpenAPI at `/docs`, `/healthz`
- `apps/worker` — Node.js BullMQ worker for async AI Writing/Speaking scoring & TTS caching
- `packages/db` — Prisma 7 PostgreSQL schema, client, and seed data
- `packages/shared` — IELTS band score rules, Zod schemas, versioned prompts, and `AiService` (`@google/genai`)
- `packages/ui` — Shared UI components

## Local Setup (≤ 5 commands)

```bash
# 1. Copy environment variables and add your GEMINI_API_KEY
cp .env.example .env

# 2. Start PostgreSQL 16, Redis 7, and MinIO
docker compose up -d

# 3. Install dependencies and generate Prisma client
pnpm install && pnpm db:generate

# 4. Run database migrations and seed original sample tests
pnpm db:migrate && pnpm db:seed

# 5. Start web, api, and worker in development mode
pnpm dev
```

URLs after `pnpm dev`:
- Web: `http://localhost:3000`
- API + OpenAPI docs: `http://localhost:4000/docs`
- API health: `http://localhost:4000/healthz`
- MinIO Console: `http://localhost:9001`

## Environment Variables

All environment variables are documented in [`.env.example`](.env.example):

| Variable | Purpose |
|---|---|
| `NODE_ENV`, `LOG_LEVEL` | Runtime mode and Pino log level |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DATABASE_URL` | PostgreSQL 16 connection |
| `REDIS_URL` | Redis 7 connection for BullMQ, sessions, and rate limits/quotas |
| `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET`, `S3_FORCE_PATH_STYLE` | S3-compatible storage (MinIO locally; R2 or GCS in production) |
| `GEMINI_API_KEY` | Google Gemini API key (server-side only) |
| `GEMINI_MODEL_SCORING`, `GEMINI_MODEL_FAST`, `GEMINI_MODEL_TRANSCRIBE`, `GEMINI_MODEL_TTS`, `GEMINI_MODEL_TTS_FALLBACK`, `GEMINI_MODEL_LIVE`, `GEMINI_TIMEOUT_MS` | Configurable Gemini model IDs and timeout |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `JWT_SECRET`, `CSRF_SECRET` | Auth secrets & API JWT verification |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth credentials (optional) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` | Telegram Login Widget verification (optional) |
| `WEB_PORT`, `API_PORT`, `APP_BASE_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL`, `CORS_ORIGIN`, `COOKIE_SECURE`, `SSE_EVENTS`, `AI_FAKE` | Service ports, endpoints, cookie security, optional SSE, and CI fixture AI mode |
| `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM` | Verification & password-reset email via Resend (`console` logs mail locally; `EMAIL_FROM` must be on a domain verified in Resend) |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | Sentry error tracking (optional) |

## Verification Commands

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build

# End-to-end (with AI_FAKE=true on worker)
npx playwright test

# Load test dry run (1,000 VUs)
DRY_RUN=true k6 run tests/load/submissions-1k.js
```
