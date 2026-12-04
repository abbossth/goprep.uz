import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

/**
 * Loads env files before any other module reads process.env. Import this first.
 * Order: this app's own .env, then the monorepo root .env (the one README tells you to create).
 * Variables already set in the real environment (Docker, Cloud Run, CI) always win.
 * Works from both src/ (tsx) and dist/ (compiled), which sit at the same depth.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
config({
  path: [path.resolve(here, '../.env'), path.resolve(here, '../../../.env')],
});
