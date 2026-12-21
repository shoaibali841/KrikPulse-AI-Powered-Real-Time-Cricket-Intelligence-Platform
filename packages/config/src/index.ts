import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { resolve } from 'node:path';
import { z } from 'zod';

const httpUrl = z
  .url()
  .refine(
    (value) => ['http:', 'https:'].includes(URL.parse(value)?.protocol ?? ''),
    'Expected HTTP(S) URL',
  );
const origin = httpUrl.refine(
  (value) => URL.parse(value)?.origin === value,
  'Expected origin without path or trailing slash',
);
const common = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});
const timeout = z.coerce.number().int().positive().max(2147483647);
const api = common
  .extend({
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    WEB_ORIGIN: origin.default('http://localhost:3000'),
    API_REQUEST_TIMEOUT_MS: timeout.default(30000),
    API_HEADERS_TIMEOUT_MS: timeout.default(10000),
    API_SHUTDOWN_TIMEOUT_MS: timeout.default(10000),
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.WEB_ORIGIN.startsWith('https://'), {
    path: ['WEB_ORIGIN'],
  })
  .refine((env) => env.API_HEADERS_TIMEOUT_MS <= env.API_REQUEST_TIMEOUT_MS, {
    path: ['API_HEADERS_TIMEOUT_MS'],
  });

// Only validate configuration consumed by the current process. Secrets and
// infrastructure URLs become required when their corresponding features ship.
export function parseApiEnv(input: Record<string, string | undefined>) {
  const result = api.safeParse(input);
  if (!result.success) {
    throw new Error(
      'Invalid API environment: ' +
        result.error.issues.map((issue) => issue.path.join('.')).join(', '),
    );
  }
  return result.data;
}
export function parseWorkerEnv(input: Record<string, string | undefined>) {
  const result = common.safeParse(input);
  if (!result.success) throw new Error('Invalid worker environment: NODE_ENV');
  return result.data;
}
export function loadRootEnv() {
  // pnpm runs application scripts from their package directory.
  const path = resolve(process.cwd(), '../../.env');
  if (process.env.NODE_ENV !== 'production' && existsSync(path)) loadEnvFile(path);
}
export type ApiEnv = ReturnType<typeof parseApiEnv>;
