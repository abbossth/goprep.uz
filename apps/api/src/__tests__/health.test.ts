import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../common/prisma.service.js';
import type { RedisService } from '../common/redis.service.js';
import { HealthController, probe } from '../modules/health/health.controller.js';

const never = () => new Promise<never>(() => undefined);

function makeController(db: () => Promise<unknown>, ping: () => Promise<string>) {
  const prisma = { client: { $queryRaw: vi.fn(db) } } as unknown as PrismaService;
  const redis = { client: { ping: vi.fn(ping) } } as unknown as RedisService;
  return new HealthController(prisma, redis);
}

function makeRes() {
  const res = { statusCode: 0, status: vi.fn((code: number) => ((res.statusCode = code), res)) };
  return res;
}

describe('probe', () => {
  it('reports ok, error and timeout', async () => {
    expect(await probe(async () => 1)).toBe('ok');
    expect(await probe(async () => Promise.reject(new Error('down')))).toBe('error');
    expect(await probe(never, 10)).toBe('timeout');
  });
});

describe('HealthController', () => {
  it('returns 200 when Postgres and Redis respond', async () => {
    const res = makeRes();
    const body = await makeController(
      async () => [1],
      async () => 'PONG',
    ).check(res as never);
    expect(res.statusCode).toBe(200);
    expect(body.status).toBe('ok');
  });

  it('answers 503 instead of hanging when a dependency never responds', async () => {
    vi.useFakeTimers();
    try {
      const res = makeRes();
      const pending = makeController(never, async () => 'PONG').check(res as never);
      await vi.advanceTimersByTimeAsync(2_000);
      const body = await pending;
      expect(res.statusCode).toBe(503);
      expect(body).toMatchObject({ status: 'degraded', checks: { db: 'timeout', redis: 'ok' } });
    } finally {
      vi.useRealTimers();
    }
  });
});
