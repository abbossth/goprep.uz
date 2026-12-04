# PROJECT BRIEF v2: finish GoPrep.uz development (Phases 1 → 3)

You are a senior full-stack engineer working on an EXISTING, DEPLOYED monorepo: **GoPrep.uz**, an AI-powered IELTS preparation platform for students in Uzbekistan. The original brief is `goprep-uz-antigravity-prompt.md` in the repo root — read it first; everything in it still applies unless this document overrides it.

Your job: finish every remaining part of Phase 1, then build Phase 2 and Phase 3, without breaking the production deployment.

---

## 0. Read before writing any code

1. Read `README.md`, every module `README.md`, `vercel.json`, `Dockerfile.api`, `Dockerfile.worker`, `turbo.json`, `.env.example`, `packages/db/prisma/schema.prisma`, and `git log` (the last ~10 commits explain recent fixes and why they were made).
2. Read the version-matched framework docs that ship in `node_modules` instead of relying on memory:
   - Next.js 16: `apps/web/node_modules/next/dist/docs/` (note: `middleware.ts` is deprecated → we use `apps/web/src/proxy.ts`).
   - Prisma 7, NestJS, BullMQ, `@google/genai` (Interactions API, TTS, Live API ephemeral tokens): their current official docs.
3. Run the project locally and confirm the baseline is green before changing anything: `pnpm install && pnpm db:generate && pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
4. Then output a written plan (milestones in the order of section 4, files/modules touched, schema changes, new env vars) and **wait for my approval** before implementing.

---

## 1. Current state (what already works — do not rebuild it)

**Stack:** pnpm 10 + Turborepo, Node 22, TypeScript strict. `apps/web` Next.js 16 + next-intl + Tailwind; `apps/api` NestJS 12; `apps/worker` BullMQ; `packages/db` Prisma 7 (`prisma-client` generator + `@prisma/adapter-pg`); `packages/shared` (AiService, Zod schemas, band/quota utils, prompts); `packages/ui`.

**Production (live):** https://goprep-uz.vercel.app — ONE Vercel project `goprep-uz`, region `fra1`:
- `web` = Vercel Service (Next.js), `api` = Vercel Service (container, `Dockerfile.api`), `worker` = Vercel Daemon (container, `Dockerfile.worker`, production-only, 1 instance, liveness probe on `:4001/healthz`).
- Routing: `/api/v1/*` → api, everything else → web (same origin; `NEXT_PUBLIC_API_URL=/api/v1`, `API_PREFIX=api/v1`).
- Postgres = Neon (Vercel Marketplace), Redis = Upstash (`rediss://`), object storage = Cloudflare R2 bucket `goprep-media` (private; presigned PUT/GET only; CORS allows the prod origin + localhost:3000).
- Pushing to `main` auto-deploys production. Preview deployments do NOT run the worker daemon.
- WebSockets are disabled in production (`NEXT_PUBLIC_WS_URL=disabled`, `REALTIME_EVENTS=false`); the web app polls `/submissions/:id` every 3 s.

**Implemented and verified end-to-end:**
- Custom email+password auth (`/auth/register`, `/auth/login`) issuing a JWT; `JWT_SECRET` must be ≥ 32 chars or the API refuses to boot.
- Onboarding (`PATCH /users/me/onboarding`), dashboard reading `/users/me`.
- Writing T1/T2 checker: timer, word count, localStorage autosave, async scoring via queue (≈ 20–25 s with `gemini-3.5-flash`), criteria bands, inline corrections, improved essay, UZ/EN explanation toggle; `testType` stored on `Submission`.
- Speaking (recorded): examiner TTS (cached in R2), MediaRecorder → presigned R2 upload (size-signed) → API verifies object with HEAD → worker sends audio to Gemini → evaluation.
- Reading/Listening practice player with auto-grading + band conversion tables.
- AI tutor "Ustoz" with conversations + optional TTS reply.
- Admin: overview, failed-job retry, plan quota edit, band-table upsert.
- Quotas: atomic per-week consumption in Postgres (`updateMany … lt limit`), refunded on final job failure / AI error; Redis daily TTS budget (`TTS_DAILY_LIMIT`).
- AiService: per-call abortable timeout, retry with backoff for 429/5xx, per-model circuit breaker, model fallback, thought tokens billed, `AiUsage` logged.
- `/healthz` on api (DB + Redis probes with 2 s budget, 503 when degraded) and worker.
- Vitest unit tests (band, quota, AI parsing, auth, health, worker retry), CI workflow (lint/typecheck/test/build), Playwright spec `tests/e2e/writing-flow.spec.ts`, k6 script `tests/load/submissions-1k.js`.

---

## 2. Hard constraints (breaking any of these breaks production)

1. **Do not change the deployment shape** without asking: keep `vercel.json` services/daemons/rewrites, keep `Dockerfile.api` and `Dockerfile.worker` at the repo root (their build context is the repo root; when you add a workspace package, add its `package.json` COPY lines to both Dockerfiles).
2. **No Edge runtime anywhere.** Vercel Services reject Edge output. Never add `export const runtime = 'edge'`; never recreate `middleware.ts` (use `src/proxy.ts`).
3. **Same-origin API.** Frontend calls go through `apiFetch` with relative `/api/v1`. Do not hardcode hosts. Every new NestJS route lives under the global prefix.
4. **Model IDs only from env** (`GEMINI_MODEL_*`). Never hardcode a model ID in business logic. Current values are in `.env.example`.
5. **All AI scoring stays async** (queue → worker). Never call Gemini for scoring inside an HTTP handler. Short tutor replies and TTS may stay synchronous but must respect quotas/budgets and timeouts.
6. **Migrations:** create them with `prisma migrate dev --name <name>` and commit the SQL. They must be backward compatible for one release (old and new worker run side by side during rollout): add nullable columns / new tables first, backfill, tighten later. Never use `db push` against Neon. Never edit an applied migration.
7. **Secrets** only from env; never commit `.env*` (only `.env.example`), never log tokens, keys or presigned URLs. Add every new env var to `.env.example`, `README.md`, and list it in your report so I can add it to Vercel (production + preview).
8. **Storage stays private.** Objects are served only via short-lived presigned GET URLs (`StorageService.getPlaybackUrl`). Uploads only via presigned PUT signed with the exact `Content-Length`.
9. **Quota correctness:** any new paid/limited feature must consume quota atomically and refund it when the work fails, the same way Writing/Speaking do.
10. Keep all existing tests passing; add tests for everything new. Don't reformat unrelated files.
11. **Ask me before adding any paid third-party service** or new infrastructure (e.g. email provider, Sentry plan, Click/Payme merchant accounts).

---

## 3. Working method

- One git branch per milestone (`feat/<milestone>`), small commits with clear messages, one PR per milestone. Never push directly to `main`.
- After each milestone: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`, run the Playwright e2e suite locally (`docker compose up -d` or local Postgres/Redis/MinIO), then show me: what changed, how to try it locally, new env vars, new migrations, screenshots of new UI.
- All UI strings go through next-intl (`uz` default, `ru`, `en`); exam content stays in English. Mobile-first, light/dark, keyboard accessible, aria labels, good contrast.
- Every new module gets/updates its `README.md`.

---

## 4. Milestones (in this order)

### M1 — Close Phase 1 gaps

1. **i18n completeness.** Most page text is hardcoded Uzbek (`apps/web/src/messages/uz.json` is ~50 lines). Move every UI string on every page into `uz.json`/`ru.json`/`en.json`, add a language switcher in the header, localized metadata per page, `hreflang` alternates, and complete `sitemap.ts` for all locales.
2. **Auth hardening.**
   - Move the JWT out of `localStorage` into an `httpOnly`, `Secure`, `SameSite=Lax` cookie (same-origin now makes this possible) and add CSRF protection (double-submit token) for state-changing requests. Keep `Authorization: Bearer` support for tests/tools.
   - Refresh/rotation or reasonable expiry + logout endpoint that revokes the session (use the existing `Session` model).
   - Rate-limit `/auth/login` and `/auth/register` per IP and per email (Redis).
   - **Google login** (OAuth) and **Telegram Login Widget** fully wired in the UI and API (hash verification already partly exists at `POST /auth/telegram`). Both must be disabled gracefully when their env vars are missing.
   - Password reset + email verification flow (ask me which email provider before integrating; build it behind an interface with a console/dev transport).
3. **Route protection & roles.** Protected pages redirect to `/[locale]/auth` when logged out; `/admin` only for `ADMIN` role, enforced in the API (guards) and the UI.
4. **Speaking full mock flow.** Today each part is a single question. Build the real flow: Part 1 (4–6 short questions, timed), Part 2 cue card with 1-min prep timer then 2-min talk with auto-stop, Part 3 (3–5 follow-ups). Examiner TTS plays each question automatically; questions come from the DB (seeded `Test`/`Question`), not constants in the page. One `Submission` per part or a combined evaluation — propose which and why. Enforce max duration (15 min) and allowed mime types client- and server-side. Show transcript with highlighted issues (the data already exists in `Evaluation.feedback`).
5. **Writing polish.** Task 1 support for Academic charts (show the chart image from the test) vs GT letters; history of a user's essays with re-open; side-by-side "your essay vs improved"; copy/download feedback as PDF.
6. **Reading & Listening player completeness.** Make sure every `QuestionType` in the schema is rendered and graded: MCQ, T/F/NG, Y/N/NG, matching headings, sentence/summary/note completion (normalised answer matching, accepted variants), map/diagram labelling (image + labels). Listening: audio player with single-play exam mode vs practice mode, section timer, transfer time. Separate Academic/GT reading band tables.
7. **Dashboard.** Estimated band per skill (latest + trend), progress chart over time, attempts history with links, streak, weak areas derived from evaluations (most frequent criterion weaknesses / question types missed).
8. **Tutor "Ustoz".** Persona picker (friendly / strict examiner / motivational) mapped to server-side TTS style prompts; context includes the user's last N mistakes (from evaluations and wrong answers); conversation list/rename/delete; streaming replies if feasible on Node runtime; quota per plan.
9. **Admin panel (full CRUD).**
   - Tests/sections/questions CRUD with a question editor for every type, audio/image upload to R2 via presigned PUT, publish/unpublish.
   - Band conversion tables editor, plans & quotas editor.
   - Users list/search, role change, quota reset.
   - Submissions browser with filters; failed AI jobs (dead-letter) view with error, retry, and discard.
   - AI cost dashboard from `AiUsage` (per day / feature / model / user, estimated cost).
   - Every admin action written to `AuditLog`.
10. **Observability.** Sentry for web, api, worker (DSN optional; no-op when unset), pino JSON logs with request id propagated api → queue job → worker.
11. **Realtime.** Keep polling as the default. Optionally implement Server-Sent Events from the api for submission status (works on Vercel Node runtime) behind a flag; do not re-enable Socket.IO in production without asking.
12. **Quality gates.**
    - Playwright e2e: sign-up → onboarding → Writing submission → result; Speaking upload (use a fixture audio file) → result; Reading test → band; admin creates a test. Run e2e in CI against local services; mock Gemini in CI via an env switch (`AI_FAKE=true` returning schema-valid fixtures) so CI costs nothing.
    - Lighthouse mobile ≥ 90 on the landing page (lazy-load audio, optimise images/fonts).
    - k6 load script for the submission endpoint (1,000 VUs) documented, with a `--dry` mode that doesn't hit Gemini.
    - Fix the 2 high-severity Dependabot alerts on `main`.

### M2 — Phase 2: monetization & growth

1. **Plans & subscriptions** with **Click** and **Payme**: checkout, idempotent webhook handlers (signature verification, replay protection, idempotency keys), `Payment` logs, subscription activation/expiry, quota upgrade on activation, receipts page. Build against their sandbox/test modes; merchant credentials come from env. Ask me before going live.
2. Promo codes (percent/fixed, expiry, usage limits) and referral program (invite link, reward = bonus checks).
3. **Full timed mock exam**: Listening → Reading → Writing → Speaking in one session with section timers, resume after disconnect, combined overall band using the official rounding rules in `packages/shared` band utils.
4. **Personal study plan** generator (weekly plan from target band, exam date, weak areas) stored in `StudyPlan`, regenerated weekly; reminders via email + **Telegram bot** (bot webhook route on the api; scheduled sends via Vercel Schedules or a BullMQ repeatable job in the worker — propose which).
5. **Vocabulary trainer** with spaced repetition (SM-2 or FSRS) built from the user's own mistakes (`VocabularyItem`).
6. **Teacher / learning-center accounts**: teacher creates groups (`TeacherGroup`), invites students, assigns tests with deadlines, sees results and band trends per student, exports CSV.

### M3 — Phase 3: premium

1. **Live Speaking examiner** with the Gemini Live API using **ephemeral tokens** minted by the api (the browser connects directly to Gemini; our server never proxies audio). Natural follow-ups and interruptions; the recorded conversation is then scored like recorded mode. Premium-only, quota-limited, hard session time cap.
2. Pronunciation drills and shadowing exercises (record → compare → feedback).
3. **PWA**: installable manifest, offline shell, cached static assets, background sync for drafts.

---

## 5. Definition of done (every milestone)

- Lint, typecheck, unit tests, build all green; e2e for the milestone's main flow passes locally and in CI.
- New migrations committed and backward compatible; seed updated with ORIGINAL sample content (never copy official Cambridge/IELTS material).
- No hardcoded strings, model IDs, hosts or secrets; `.env.example` + README updated.
- Works on a 360 px mobile viewport, in light and dark mode, and in all three locales.
- Report: summary of changes, how to test locally, new env vars (name + purpose + example), new migrations, known limitations, and what you need from me.

Start with step 0 and send me the plan. Do not start implementing until I approve it.
