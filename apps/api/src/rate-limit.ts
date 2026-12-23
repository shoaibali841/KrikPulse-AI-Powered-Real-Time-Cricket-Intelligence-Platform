import { createHmac } from 'node:crypto';
import { createClient } from 'redis';
import type { RequestHandler } from 'express';
import type { AuthEnv } from '@krikpulse/config';
import { HttpError } from './errors.js';

const incrementWindow = `local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return n`;
export function createAuthLimiter(
  config: AuthEnv,
  onError: () => void,
): {
  redis: { connect(): Promise<unknown>; destroy(): void; readonly isOpen: boolean };
  middleware: RequestHandler;
} {
  const redis = createClient({
    url: config.REDIS_URL,
    disableOfflineQueue: true,
    socket: { connectTimeout: config.REDIS_TIMEOUT_MS, reconnectStrategy: false },
  });
  redis.on('error', onError);
  const middleware: RequestHandler = async (req, res, next) => {
    // Express trust proxy stays false. Forwarded headers cannot choose an identity.
    const identity = createHmac('sha256', config.JWT_SECRET)
      .update(req.ip ?? req.socket.remoteAddress ?? 'unknown')
      .digest('hex');
    let count: unknown;
    try {
      if (!redis.isReady) throw new Error('Unavailable');
      count = await redis
        .withCommandOptions({ timeout: config.REDIS_TIMEOUT_MS, rejectInFlight: true })
        .eval(incrementWindow, {
          keys: [`krikpulse:auth:${identity}`],
          arguments: [String(config.AUTH_RATE_WINDOW_SECONDS)],
        });
    } catch {
      throw new HttpError(503, 'AUTH_UNAVAILABLE', 'Authentication temporarily unavailable');
    }
    if (typeof count !== 'number')
      throw new HttpError(503, 'AUTH_UNAVAILABLE', 'Authentication temporarily unavailable');
    if (count > config.AUTH_RATE_MAX) {
      res.setHeader('Retry-After', config.AUTH_RATE_WINDOW_SECONDS);
      throw new HttpError(429, 'RATE_LIMITED', 'Too many authentication attempts; try again later');
    }
    next();
  };
  return { redis, middleware };
}
