import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import pino from 'pino';

export interface RequestWithContext extends Request {
  requestId?: string;
}

export const apiLogger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: { service: 'goprep-api' },
});

/**
 * Attaches/propagates X-Request-Id across HTTP requests and logs structured request summaries.
 */
export function requestIdMiddleware(req: RequestWithContext, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id')?.trim();
  const requestId = incoming && incoming.length <= 128 ? incoming : randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    apiLogger.info(
      {
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Date.now() - startedAt,
      },
      'http_request',
    );
  });

  next();
}

/**
 * Optional error reporting hook (no-op unless SENTRY_DSN is configured).
 */
export function reportException(err: unknown, context?: Record<string, unknown>): void {
  if (!process.env.SENTRY_DSN) return;
  const message = err instanceof Error ? err.message : String(err);
  apiLogger.error({ sentryEnabled: true, err: message, ...context }, 'captured_exception');
}
