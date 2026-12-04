import { Injectable } from '@nestjs/common';
import { PlatformKeyResolver, type ResolvedGeminiKey } from '@goprep/db';
import { AiService, loadAiConfigFromEnv, type AiUsageLogger } from '@goprep/shared';
import { PrismaService } from './prisma.service.js';

/**
 * Hands out AiService instances bound to the current platform Gemini key: the one an admin
 * saved in Settings, or GEMINI_API_KEY. A new key takes effect without a redeploy.
 */
@Injectable()
export class AiProvider {
  private readonly resolver: PlatformKeyResolver;
  private readonly services = new Map<string, AiService>();
  private currentKey: string | null = null;

  constructor(prisma: PrismaService) {
    this.resolver = new PlatformKeyResolver(prisma.client);
  }

  resolveKey(): Promise<ResolvedGeminiKey> {
    return this.resolver.geminiKey();
  }

  /** Call after an admin changes the key so this instance switches immediately. */
  invalidate(): void {
    this.resolver.invalidate();
  }

  /** `name` separates services that log usage differently (one cached instance per name). */
  async get(name = 'default', usageLogger?: AiUsageLogger): Promise<AiService> {
    const { apiKey } = await this.resolver.geminiKey();
    if (apiKey !== this.currentKey) {
      this.services.clear();
      this.currentKey = apiKey;
    }
    let service = this.services.get(name);
    if (!service) {
      service = new AiService({ ...loadAiConfigFromEnv(), apiKey }, usageLogger);
      this.services.set(name, service);
    }
    return service;
  }
}
