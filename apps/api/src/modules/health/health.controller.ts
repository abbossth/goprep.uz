import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { PrismaService } from '../../common/prisma.service.js';
import { RedisService } from '../../common/redis.service.js';

/** Each dependency check must answer within this budget, so /healthz itself can never hang. */
export const HEALTH_CHECK_TIMEOUT_MS = 2_000;

export type ProbeResult = 'ok' | 'error' | 'timeout';

export async function probe(
  check: () => Promise<unknown>,
  timeoutMs = HEALTH_CHECK_TIMEOUT_MS,
): Promise<ProbeResult> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      check().then(
        () => 'ok' as const,
        () => 'error' as const,
      ),
      new Promise<'timeout'>((resolve) => {
        timer = setTimeout(() => resolve('timeout'), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

@ApiTags('health')
@Controller('healthz')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /**
   * 200 when Postgres and Redis both respond, 503 otherwise, so load balancers and
   * Cloud Run probes can actually see a degraded instance.
   */
  @Get()
  async check(@Res({ passthrough: true }) res: Response) {
    const [db, redis] = await Promise.all([
      probe(() => this.prisma.client.$queryRaw`SELECT 1`),
      probe(async () => {
        const pong = await this.redis.client.ping();
        if (pong !== 'PONG') throw new Error(`Unexpected Redis reply: ${pong}`);
      }),
    ]);

    const healthy = db === 'ok' && redis === 'ok';
    res.status(healthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);

    return {
      status: healthy ? 'ok' : 'degraded',
      service: 'goprep-api',
      timestamp: new Date().toISOString(),
      checks: { db, redis },
    };
  }
}
