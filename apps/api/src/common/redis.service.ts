import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  public readonly client: Redis;

  constructor() {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    // This connection serves request-path commands (rate limits, quota mirror, TTS budget).
    // `maxRetriesPerRequest: null` would queue them forever while Redis is down, hanging every
    // guarded request; a bounded retry makes them fail fast so fail-open/closed logic runs.
    // (BullMQ needs `null`, but it uses its own connections in QueueService, not this one.)
    this.client = new Redis(redisUrl, {
      maxRetriesPerRequest: 1,
      connectTimeout: 2_000,
      lazyConnect: true,
    });
  }

  async checkRateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
    const count = await this.client.incr(key);
    if (count === 1) {
      await this.client.expire(key, windowSeconds);
    }
    return count <= limit;
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
  }
}
