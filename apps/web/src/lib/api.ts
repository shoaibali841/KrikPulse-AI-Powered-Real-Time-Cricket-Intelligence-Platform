import { z } from 'zod';
import { publicEnv } from './env';

export class RequestFailure extends Error {
  constructor(public status: number) {
    super(
      status === 401
        ? 'Your session expired. Please log in again.'
        : status === 403
          ? 'This action is available to fans only.'
          : status === 409
            ? 'This over is locked or you already submitted a prediction.'
            : status === 422
              ? 'Your message was rejected by moderation. Please revise it.'
              : status === 429
                ? 'Too many requests. Wait a moment before trying again.'
                : status === 503
                  ? 'This service is temporarily unavailable. Please try later.'
                  : status === 404
                    ? 'This match is unavailable.'
                    : 'The request could not be completed.',
    );
  }
}
export async function api<T>(
  path: string,
  schema: z.ZodType<T>,
  options: { signal?: AbortSignal; token?: string; body?: unknown } = {},
): Promise<T> {
  if (!publicEnv.NEXT_PUBLIC_API_URL) throw new Error('The API endpoint is not configured.');
  const timeout = AbortSignal.timeout(publicEnv.NEXT_PUBLIC_LIVE_TIMEOUT_MS);
  const response = await fetch(new URL(path, publicEnv.NEXT_PUBLIC_API_URL), {
    method: options.body === undefined ? 'GET' : 'POST',
    cache: 'no-store',
    signal: options.signal ? AbortSignal.any([timeout, options.signal]) : timeout,
    headers: {
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  if (!response.ok) throw new RequestFailure(response.status);
  return schema.parse(await response.json());
}
export function failureMessage(error: unknown) {
  return error instanceof RequestFailure
    ? error.message
    : 'Unable to synchronize. Check your connection and try again.';
}
export const matchPath = (id: string, suffix: string) =>
  `/api/matches/${encodeURIComponent(id)}/${suffix}`;
