# @goprep/worker

Node.js BullMQ worker for GoPrep.uz processing async Writing and Speaking AI evaluations via `AiService` (`@google/genai`).

- Exposes `/healthz` on `WORKER_PORT` (default `4001`) for Cloud Run probes.
- Persists `Evaluation` and `AiUsage` rows in PostgreSQL.
- Retains failed jobs in BullMQ for admin DLQ inspection and retry.
