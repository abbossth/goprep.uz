import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../common/prisma.service.js';
import { RedisService } from '../../common/redis.service.js';

@ApiTags('health')
@Controller('healthz')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  async check() {
    let db = 'ok';
    let redis = 'ok';

    try {
      await this.prisma.client.$queryRaw`SELECT 1`;
    } catch {
      db = 'error';
    }

    try {
      const pong = await this.redis.client.ping();
      if (pong !== 'PONG') redis = 'error';
    } catch {
      redis = 'error';
    }

    return {
      status: db === 'ok' && redis === 'ok' ? 'ok' : 'degraded',
      service: 'goprep-api',
      timestamp: new Date().toISOString(),
      checks: { db, redis },
    };
  }
}
