import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import type { PrismaClient } from './generated/prisma/client.js';

/** Setting key for the Gemini API key an admin sets in the app (overrides GEMINI_API_KEY). */
export const GEMINI_API_KEY_SETTING = 'gemini_api_key';

type Env = Record<string, string | undefined>;

const FORMAT = 'v1';

/**
 * AES-256-GCM key derived from a server secret. SETTINGS_ENCRYPTION_KEY can be set on its own;
 * otherwise the auth secret is used, so no new environment variable is required.
 */
function encryptionKey(env: Env): Buffer {
  const secret = env.SETTINGS_ENCRYPTION_KEY || env.BETTER_AUTH_SECRET || env.JWT_SECRET;
  if (!secret) {
    throw new Error('SETTINGS_ENCRYPTION_KEY (or BETTER_AUTH_SECRET) is required for secrets');
  }
  return Buffer.from(hkdfSync('sha256', secret, 'goprep-platform-settings', 'aes-256-gcm', 32));
}

export function encryptSecret(plain: string, env: Env = process.env): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(env), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [FORMAT, iv.toString('base64'), tag.toString('base64'), body.toString('base64')].join(':');
}

export function decryptSecret(stored: string, env: Env = process.env): string {
  const [format, iv, tag, body] = stored.split(':');
  if (format !== FORMAT || !iv || !tag || !body) throw new Error('Unknown secret format');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(env), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64')), decipher.final()]).toString(
    'utf8',
  );
}

/** Only ever show the last four characters of a key. */
export function lastFour(secret: string): string {
  return secret.slice(-4);
}

export interface ResolvedGeminiKey {
  apiKey: string;
  /** admin = set in the app, env = GEMINI_API_KEY, none = no key at all. */
  source: 'admin' | 'env' | 'none';
  /** Set when an admin key exists but cannot be decrypted (e.g. the auth secret was rotated). */
  error?: string;
}

/**
 * Reads the Gemini key an admin saved, falling back to GEMINI_API_KEY. Cached briefly so every
 * AI call does not hit the database; other instances pick up a change within `ttlMs`.
 */
export class PlatformKeyResolver {
  private cache: { value: ResolvedGeminiKey; at: number } | null = null;
  private inflight: Promise<ResolvedGeminiKey> | null = null;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly ttlMs = 30_000,
    private readonly env: Env = process.env,
  ) {}

  invalidate(): void {
    this.cache = null;
  }

  async geminiKey(): Promise<ResolvedGeminiKey> {
    if (this.cache && Date.now() - this.cache.at < this.ttlMs) return this.cache.value;
    this.inflight ??= this.load().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async load(): Promise<ResolvedGeminiKey> {
    const envKey = this.env.GEMINI_API_KEY ?? '';
    const fallback: ResolvedGeminiKey = { apiKey: envKey, source: envKey ? 'env' : 'none' };
    let value = fallback;
    try {
      const row = await this.prisma.platformSetting.findUnique({
        where: { key: GEMINI_API_KEY_SETTING },
      });
      if (row) {
        try {
          value = { apiKey: decryptSecret(row.value, this.env), source: 'admin' };
        } catch {
          value = { ...fallback, error: 'decrypt_failed' };
        }
      }
    } catch {
      // Database unreachable: keep serving with the environment key.
      value = this.cache?.value ?? fallback;
    }
    this.cache = { value, at: Date.now() };
    return value;
  }
}
