import 'reflect-metadata';
import './load-env.js';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { getJwtSecret } from './common/auth.guard.js';
import { apiLogger, requestIdMiddleware } from './common/observability.js';

async function bootstrap() {
  // Fail fast on a missing/weak JWT secret instead of discovering it on the first request.
  getJwtSecret();

  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  app.use(requestIdMiddleware);

  // Behind Vercel's proxy the socket address is the proxy, not the user, so every client
  // would share one IP and one auth rate-limit bucket. Vercel overwrites X-Forwarded-For
  // (clients cannot spoof it), so trusting it gives req.ip the real client address.
  // Set TRUST_PROXY=false when running without a proxy that rewrites that header.
  if (process.env.TRUST_PROXY !== 'false') {
    app.getHttpAdapter().getInstance().set('trust proxy', true);
  }

  // On Vercel the API shares the web origin and is mounted under a path (e.g. /api/v1);
  // locally it runs at the root of its own port.
  const prefix = (process.env.API_PREFIX ?? '').replace(/^\/+|\/+$/g, '');
  if (prefix) {
    app.setGlobalPrefix(prefix);
  }

  const allowedOrigin = process.env.CORS_ORIGIN || 'http://localhost:3000';
  app.enableCors({
    origin: allowedOrigin.split(',').map((o) => o.trim()),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Request-Id'],
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('GoPrep.uz API')
    .setDescription('AI-powered IELTS preparation platform API for Uzbekistan')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup(prefix ? `${prefix}/docs` : 'docs', app, document);

  // PORT is injected by container platforms (Vercel, Cloud Run); API_PORT is for local dev.
  const port = Number(process.env.PORT || process.env.API_PORT || 4000);
  await app.listen(port, '0.0.0.0');
  apiLogger.info({ port }, 'GoPrep.uz API listening');
}

bootstrap().catch((err) => {
  apiLogger.error({ err }, 'Failed to start GoPrep.uz API');
  process.exit(1);
});
