import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

/**
 * Loads packages/db/.env, then the monorepo root .env (the one README tells you to create).
 * Variables already present in the environment always win.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
config({ path: [path.join(here, '.env'), path.join(here, '../../.env')] });
