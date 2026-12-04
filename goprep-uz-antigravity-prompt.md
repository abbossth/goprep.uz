# PROJECT BRIEF: goprep.uz — AI-powered IELTS preparation platform for Uzbekistan

You are a senior full-stack engineer and software architect. Build a production-grade web platform called **GoPrep.uz** (domain: goprep.uz) that helps students in Uzbekistan prepare for the IELTS exam using AI. Work in phases, show me a plan first, and do not move to the next phase until the current one builds, passes tests, and runs locally.

---

## 1. Product overview

- **Audience:** Uzbek students (16–30 y.o.) preparing for IELTS Academic and General Training, mostly on mobile phones, often on slow internet.
- **Interface languages:** Uzbek (Latin, default), Russian, English. All UI strings via i18n (next-intl). Exam content itself is in English.
- **Core promise:** realistic mock tests + instant AI feedback on Writing and Speaking + a personal study plan + an AI tutor that explains in Uzbek.
- **Design:** original, modern, mobile-first, clean. Light and dark mode. Do NOT copy the design, texts, names or assets of any competitor (e.g. goprep.gg / ielts.gg).
- **Legal:** footer must say: "IELTS® is a registered trademark of British Council, IDP and Cambridge University Press & Assessment. GoPrep.uz is not affiliated with or endorsed by them." All test content must be ORIGINAL — never scrape or copy official Cambridge/IELTS materials.

---

## 2. Tech stack (use exactly this unless you have a strong reason — ask me first)

- **Monorepo:** pnpm + Turborepo, TypeScript strict everywhere.
  - `apps/web` — Next.js (latest stable, App Router, React Server Components), Tailwind CSS, shadcn/ui, next-intl.
  - `apps/api` — NestJS (REST + WebSocket gateway), Zod/class-validator validation, OpenAPI docs at `/docs`.
  - `apps/worker` — Node.js worker processing AI jobs from the queue (BullMQ).
  - `packages/db` — Prisma schema + client (PostgreSQL).
  - `packages/shared` — shared types, Zod schemas, band-score utils, prompt templates.
  - `packages/ui` — shared UI components.
- **Database:** PostgreSQL 16. **Cache/queue:** Redis 7 + BullMQ.
- **File storage:** S3-compatible (Cloudflare R2 or Google Cloud Storage) for audio recordings and cached TTS audio. Use presigned upload URLs; audio never passes through the API server.
- **AI:** Google Gemini via the official `@google/genai` SDK. Wrap ALL AI calls in one `AiService` abstraction (`packages/shared/ai`) so models/providers can be swapped by config.
  - Scoring & feedback (Writing/Speaking): `gemini-3.5-flash`
  - Cheap tasks (classification, audio → transcript, short tutor replies): `gemini-3.1-flash-lite`
  - TTS (examiner voice, tutor voice in Uzbek with mood/style prompts): `gemini-2.5-flash-preview-tts` (fallback `gemini-3.1-flash-tts-preview`)
  - Real-time speaking examiner (premium only, Phase 3): `gemini-3.1-flash-live-preview` via Live API with **ephemeral tokens** — the browser connects directly to Gemini, not through our server.
  - IMPORTANT: model IDs change often. Before coding, check the current Gemini API docs and put every model ID in env/config, never hardcode in business logic.
- **Auth:** Auth.js (NextAuth) or Better Auth — email+password, Google login, Telegram Login Widget. JWT for API.
- **Payments (Phase 2):** Click and Payme (Uzbek payment systems) — subscription plans, idempotent webhook handlers, payment logs.
- **Observability:** Sentry (web, api, worker), structured JSON logs (pino), health endpoints `/healthz`.
- **Infra:** Docker for each app, `docker-compose.yml` for local dev (postgres, redis, minio). Deployment target: Google Cloud Run (web, api, worker as separate services) + Cloud SQL + Memorystore. Cloudflare in front (DNS for goprep.uz, CDN, WAF). GitHub Actions CI: lint, typecheck, test, build, deploy.

---

## 3. Architecture rules (non-negotiable — the platform must scale to 100k+ users)

1. **Stateless services.** No in-memory sessions or files. Sessions/rate limits in Redis, files in object storage.
2. **All AI work is async.** API validates the request, stores a `Submission` with status `QUEUED`, pushes a BullMQ job, returns immediately. Worker processes it and pushes the result to the client via WebSocket (fallback: polling). Never call Gemini inside an HTTP request handler for scoring.
3. **Resilience for AI calls:** timeouts, retry with exponential backoff + jitter, circuit breaker, model fallback (`3.5-flash` → `3.1-flash-lite`), dead-letter queue, and an admin view of failed jobs.
4. **Structured AI output:** every scoring call uses Gemini JSON mode / `responseSchema`; validate the response with Zod; on invalid output retry once, then mark `FAILED`.
5. **Quotas per plan** (enforced in API + Redis): e.g. Free = 2 Writing checks + 1 Speaking mock per week. Make limits configurable in DB.
6. **Cache TTS audio.** Examiner questions are generated once, stored in object storage, served via CDN. Key = hash(text + voice + style).
7. **Security:** rate limiting, CSRF protection, input sanitization, file type/size checks for audio (max 15 min, webm/ogg/mp3), secrets only from env, no API keys in the browser.
8. **Cost tracking:** log tokens/audio seconds per AI call into an `AiUsage` table (user, feature, model, cost estimate) and show totals in admin.

---

## 4. Features by phase

### Phase 1 — MVP (build this first)
1. **Landing page** (uz/ru/en): hero, how it works, features, pricing preview, FAQ, testimonials placeholder, CTA. SEO metadata, OpenGraph, sitemap, robots.
2. **Auth & onboarding:** sign up/login; onboarding asks target band, exam date, test type (Academic/GT), current level → saved to profile.
3. **Writing checker (Task 1 & Task 2):**
   - Editor with timer (20/40 min), live word counter, autosave.
   - AI evaluation by the 4 official criteria: Task Achievement/Response, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy. Each criterion: band (0–9 in 0.5 steps), strengths, weaknesses, concrete examples quoted from the essay.
   - Inline corrections (highlight error → suggestion → short explanation), an improved model version of the essay, and a "what to do to get +0.5/+1 band" list.
   - Explanations available in Uzbek with a toggle (UZ / EN).
4. **Speaking mock (Parts 1, 2, 3) — recorded mode:**
   - Examiner questions played as TTS audio (British/neutral English voice), Part 2 cue card with 1-min prep timer + 2-min talk.
   - Browser records each answer (MediaRecorder), uploads via presigned URL.
   - Worker sends audio directly to Gemini (no separate STT service) to get transcript + evaluation on 4 criteria: Fluency & Coherence, Lexical Resource, Grammatical Range & Accuracy, Pronunciation. Show transcript with highlighted issues, filler words count, speaking rate, band per criterion, overall band, tips.
5. **Reading & Listening practice:** test player with question types (multiple choice, T/F/NG, Y/N/NG, matching headings, sentence/summary/note completion, map/diagram labelling). Auto-grading; raw score → band conversion from an editable table in DB (separate tables for Academic and GT Reading).
6. **Dashboard:** current estimated band per skill, progress chart over time, history of attempts, streak, weak areas.
7. **AI tutor "Ustoz"** (chat): answers IELTS questions in Uzbek/Russian/English, explains grammar/vocabulary, references the user's last mistakes. Optional "listen" button → Uzbek TTS reply. Tutor personas with different voice moods (friendly, strict examiner, motivational) selected via TTS style prompt.
8. **Admin panel** (`/admin`, role-based): CRUD for tests, questions, audio, band conversion tables, plans/quotas; view users, submissions, failed AI jobs, AI cost dashboard.

### Phase 2 — Monetization & growth
- Subscription plans + Click/Payme payments, promo codes, referral program.
- Full timed mock exam (all 4 sections) with combined overall band.
- Personal study plan generator (weekly plan based on target band, exam date, weak areas), reminders via email + Telegram bot.
- Vocabulary trainer (spaced repetition) built from the user's own mistakes.
- "Teacher / learning center" accounts: a teacher creates groups, assigns tests, sees students' results.

### Phase 3 — Premium
- Live Speaking examiner (Gemini Live API, real-time conversation, interruptions, natural follow-ups), then scored like the recorded mode.
- Pronunciation drills, shadowing exercises.
- Mobile app (PWA first, installable).

---

## 5. Band score rules (implement in `packages/shared/band.ts` with unit tests)

- Criterion bands: 0–9 in 0.5 steps.
- Writing overall: Task 2 counts **twice** as much as Task 1.
- Overall IELTS band = average of the 4 skill bands rounded to the nearest 0.5, where an average ending in .25 rounds UP to .5 and .75 rounds UP to the next whole band (e.g. 6.25 → 6.5, 6.75 → 7.0, 6.1 → 6.0).
- Always show: "This is an AI estimate, not an official IELTS score."

---

## 6. AI prompt design (put templates in `packages/shared/prompts/`, versioned)

- System prompt for the examiner: act as an experienced, strict but fair IELTS examiner, use only the public IELTS band descriptors, never inflate scores, quote the candidate's own words as evidence, return ONLY JSON matching the schema.
- Include few-shot calibration examples (essays at band 5, 6.5, 8) — I will provide real samples later; create placeholders.
- Language of feedback controlled by a `feedbackLanguage` param (uz/ru/en).
- Store `promptVersion` and `model` with every result so we can re-evaluate and compare later.

---

## 7. Data model (starting point — refine it)

`User`, `Profile` (targetBand, examDate, testType, level, locale), `Plan`, `Subscription`, `Payment`, `Quota`, `Test`, `Section`, `Question`, `Attempt`, `Answer`, `Submission` (type: WRITING_T1 | WRITING_T2 | SPEAKING, status: QUEUED | PROCESSING | DONE | FAILED), `Evaluation` (criteria JSON, overallBand, feedback JSON, model, promptVersion), `AudioAsset`, `TtsCache`, `TutorConversation`, `TutorMessage`, `VocabularyItem`, `StudyPlan`, `AiUsage`, `AuditLog`, `TeacherGroup` (Phase 2).

---

## 8. Quality requirements

- Unit tests (Vitest) for band logic, quota logic, prompt/response parsing; e2e tests (Playwright) for sign-up → Writing submission → result.
- Lighthouse mobile score ≥ 90 on landing page; pages must work on 3G (lazy-load audio, compress images, use streaming/SSR).
- Accessibility: keyboard navigation, aria labels, good contrast.
- Every module has a README. Root README explains local setup in ≤ 5 commands and lists all env variables (`.env.example`).
- Load test script (k6) for the submission endpoint simulating 1,000 concurrent users.

---

## 9. How to work

1. First, read the current docs for Next.js, NestJS, Prisma, BullMQ and the Gemini API (`@google/genai`, TTS, Live API ephemeral tokens) and confirm model IDs.
2. Output an implementation plan (folders, modules, milestones) and wait for my approval.
3. Implement Phase 1 step by step: monorepo skeleton → docker-compose → DB schema → auth → Writing checker (end-to-end through the queue) → Speaking mock → Reading/Listening → dashboard → tutor → admin.
4. After each step: run lint, typecheck, tests; show me what works and how to try it locally.
5. Seed the DB with 2 original Writing tasks, 1 Speaking set (Parts 1–3), 1 Reading and 1 Listening practice test (original content, clearly marked as sample).
6. Never commit secrets. Ask me before adding any paid third-party service not listed above.
