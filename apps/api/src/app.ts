import { randomUUID } from 'node:crypto';
import express, { type ErrorRequestHandler, type Router } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import type { ApiEnv } from '@krikpulse/config';
import type { HealthResponse } from '@krikpulse/contracts';
import { createLogger, type Logger } from '@krikpulse/logger';
import { HttpError } from './errors.js';

export function createApp(
  config: ApiEnv,
  logger: Logger = createLogger('api'),
  authRouter?: Router,
  matchRouter?: Router,
  socialRouter?: Router,
): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    const requestId = randomUUID();
    const started = performance.now();
    res.locals.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    res.on('finish', () => {
      logger.info('request.completed', {
        requestId,
        status: res.statusCode,
        durationMs: Math.round(performance.now() - started),
      });
    });
    next();
  });
  app.use(helmet());
  app.use(cors({ origin: config.WEB_ORIGIN, exposedHeaders: ['X-Request-Id'] }));
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    const body: HealthResponse = { status: 'ok' };
    res.status(200).json(body);
  });
  if (authRouter) app.use(authRouter);
  if (matchRouter) app.use(matchRouter);
  if (socialRouter) app.use(socialRouter);
  app.use((_req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Route not found', requestId: res.locals.requestId },
    });
  });
  const handleError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (res.headersSent) return next(error);
    const type =
      typeof error === 'object' && error !== null && 'type' in error ? error.type : undefined;
    const status =
      error instanceof HttpError
        ? error.status
        : type === 'entity.too.large'
          ? 413
          : type === 'entity.parse.failed'
            ? 400
            : 500;
    const code =
      error instanceof HttpError
        ? error.code
        : status === 413
          ? 'PAYLOAD_TOO_LARGE'
          : status === 400
            ? 'INVALID_JSON'
            : 'INTERNAL_ERROR';
    logger.error('request.failed', { requestId: res.locals.requestId as string, status, code });
    res.status(status).json({
      error: {
        code,
        message:
          error instanceof HttpError
            ? error.message
            : status === 500
              ? 'Internal server error'
              : status === 413
                ? 'Request body too large'
                : 'Invalid JSON body',
        requestId: res.locals.requestId,
      },
    });
  };
  app.use(handleError);
  return app;
}
