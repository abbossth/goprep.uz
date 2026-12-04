import 'reflect-metadata';
import './load-env.js';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import pino from 'pino';
import { AppModule } from './app.module.js';
import { getJwtSecret } from './common/auth.guard.js';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: { service: 'goprep-api' },
});

async function bootstrap() {
  // Fail fast on a missing/weak JWT secret instead of discovering it on the first request.
  getJwtSecret();

  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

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
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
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
  logger.info({ port }, 'GoPrep.uz API listening');
}

bootstrap().catch((err) => {
  logger.error({ err }, 'Failed to start GoPrep.uz API');
  process.exit(1);
});
