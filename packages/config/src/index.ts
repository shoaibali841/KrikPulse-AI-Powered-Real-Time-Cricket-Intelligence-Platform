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
  const result = api.safeParse({ ...input, API_PORT: input.API_PORT ?? input.PORT });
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

const realtime = common
  .extend({
    WS_CHANNEL: z
      .string()
      .regex(/^krikpulse:[a-zA-Z0-9:_-]{1,100}$/)
      .default('krikpulse:balls'),
    WS_MAX_CONNECTIONS: z.coerce.number().int().min(1).max(100000).default(1000),
    WS_UPGRADES_PER_SECOND: z.coerce.number().int().min(1).max(10000).default(100),
    WS_MAX_PAYLOAD_BYTES: z.coerce.number().int().min(128).max(65536).default(1024),
    WS_MAX_BUFFERED_BYTES: z.coerce.number().int().min(4096).max(1048576).default(65536),
    WS_REPLAY_BATCH: z.coerce.number().int().min(1).max(500).default(100),
    WS_REPLAY_BUFFER_EVENTS: z.coerce.number().int().min(1).max(2000).default(200),
    WS_RECONCILE_MS: z.coerce.number().int().min(50).max(10000).default(250),
    WS_HEARTBEAT_MS: z.coerce.number().int().min(100).max(60000).default(15000),
    WS_CLOSE_TIMEOUT_MS: timeout.default(1000),
    WS_UPGRADE_TIMEOUT_MS: timeout.default(5000),
    WS_METRICS_MS: z.coerce.number().int().min(1000).max(3600000).default(30000),
    PUB_BATCH: z.coerce.number().int().min(1).max(500).default(50),
    PUB_POLL_MS: z.coerce.number().int().min(25).max(10000).default(100),
    PUB_LEASE_MS: z.coerce.number().int().min(100).max(600000).default(15000),
    PUB_COMMAND_TIMEOUT_MS: timeout.default(3000),
    PUB_RETRY_BASE_MS: z.coerce.number().int().min(50).max(30000).default(250),
    PUB_RETRY_MAX_MS: z.coerce.number().int().min(50).max(60000).default(5000),
  })
  .refine(
    (env) =>
      env.PUB_RETRY_MAX_MS >= env.PUB_RETRY_BASE_MS &&
      env.PUB_LEASE_MS > env.PUB_COMMAND_TIMEOUT_MS &&
      env.WS_REPLAY_BUFFER_EVENTS >= env.WS_REPLAY_BATCH,
    { message: 'Invalid realtime bounds' },
  );
export function parseRealtimeEnv(input: Record<string, string | undefined>) {
  const result = realtime.safeParse(input);
  if (!result.success)
    throw new Error(
      'Invalid realtime configuration: ' +
        result.error.issues.map((issue) => issue.path.join('.')).join(', '),
    );
  return result.data;
}
export type RealtimeEnv = ReturnType<typeof parseRealtimeEnv>;

const databaseUrl = z
  .url()
  .refine((value) => ['postgres:', 'postgresql:'].includes(new URL(value).protocol));
const database = common
  .extend({
    DATABASE_URL: databaseUrl,
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    DATABASE_TIMEOUT_MS: timeout.default(10000),
  })
  .refine(
    (env) => {
      if (env.NODE_ENV !== 'production') return true;
      const query = new URL(env.DATABASE_URL).searchParams;
      // pg uses the last repeated query value; never validate only the first one.
      return query.getAll('sslmode').length === 1 && query.get('sslmode') === 'verify-full';
    },
    { path: ['DATABASE_URL'] },
  );

function railwayPrivateRedis(value: string) {
  const url = new URL(value);
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.railway\.internal$/.test(url.hostname)) return false;
  if (url.search || url.hash || !/^\/(?:\d+)?$|^$/.test(url.pathname)) return false;
  try {
    return [url.username, url.password].every((value) => {
      const decoded = decodeURIComponent(value);
      return (
        decoded.length > 0 &&
        [...decoded].every(
          (char) => char.codePointAt(0)! > 32 && char.codePointAt(0)! !== 127 && !/\s/u.test(char),
        )
      );
    });
  } catch {
    return false;
  }
}
const auth = common
  .extend({
    REDIS_URL: z.url().refine((value) => ['redis:', 'rediss:'].includes(new URL(value).protocol)),
    REDIS_ALLOW_RAILWAY_PRIVATE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    REDIS_TIMEOUT_MS: timeout.default(5000),
    JWT_SECRET: z.string().regex(/^[a-fA-F0-9]{64,}$/),
    JWT_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
    JWT_ISSUER: z.string().min(1).default('krikpulse-api'),
    JWT_AUDIENCE: z.string().min(1).default('krikpulse-clients'),
    PASSWORD_HASH_COST: z.coerce.number().int().min(10).max(14).default(12),
    AUTH_RATE_WINDOW_SECONDS: z.coerce.number().int().min(1).max(86400).default(900),
    AUTH_RATE_MAX: z.coerce.number().int().min(1).max(10000).default(20),
  })
  .refine(
    (env) =>
      env.NODE_ENV !== 'production' ||
      new URL(env.REDIS_URL).protocol === 'rediss:' ||
      (env.REDIS_ALLOW_RAILWAY_PRIVATE && railwayPrivateRedis(env.REDIS_URL)),
    {
      path: ['REDIS_URL'],
    },
  );

export function parseDatabaseEnv(input: Record<string, string | undefined>) {
  const result = database.safeParse(input);
  if (!result.success)
    throw new Error(
      'Invalid database environment: ' +
        result.error.issues.map((issue) => issue.path.join('.')).join(', '),
    );
  return result.data;
}
export function parseAuthEnv(input: Record<string, string | undefined>) {
  const result = auth.safeParse(input);
  if (!result.success)
    throw new Error(
      'Invalid authentication environment: ' +
        result.error.issues.map((issue) => issue.path.join('.')).join(', '),
    );
  return result.data;
}
export function parseTestDatabaseEnv(input: Record<string, string | undefined>) {
  const target = databaseUrl.safeParse(input.TEST_DATABASE_URL);
  if (input.NODE_ENV !== 'test' || !target.success)
    throw new Error('An explicit isolated test database is required');
  const url = new URL(target.data);
  const normal = input.DATABASE_URL ? new URL(input.DATABASE_URL) : undefined;
  if (
    !/^krikpulse_test_[a-z0-9_]+$/.test(url.pathname.slice(1)) ||
    url.search ||
    (normal && normal.pathname === url.pathname)
  ) {
    throw new Error('Unsafe test database target');
  }
  return parseDatabaseEnv({ ...input, DATABASE_URL: target.data });
}
export type DatabaseEnv = ReturnType<typeof parseDatabaseEnv>;
export type AuthEnv = ReturnType<typeof parseAuthEnv>;

const simulator = z
  .object({
    SIM_INTERVAL_MS: z.coerce.number().int().min(1000).max(2500).default(2000),
    SIM_POLL_MS: z.coerce.number().int().min(25).max(250).default(100),
    SIM_RETRY_BASE_MS: timeout.default(250),
    SIM_RETRY_MAX_MS: timeout.default(2000),
    SIM_MAX_FAILURES: z.coerce.number().int().min(1).max(100).default(8),
    SIM_TRANSACTION_TIMEOUT_MS: timeout.default(5000),
    WORKER_SHUTDOWN_TIMEOUT_MS: timeout.default(10000),
  })
  .refine(
    (env) =>
      env.SIM_RETRY_BASE_MS <= env.SIM_RETRY_MAX_MS &&
      env.SIM_TRANSACTION_TIMEOUT_MS < env.WORKER_SHUTDOWN_TIMEOUT_MS,
  );
export function parseSimulatorEnv(input: Record<string, string | undefined>) {
  const result = simulator.safeParse(input);
  if (!result.success) throw new Error('Invalid simulator configuration');
  return result.data;
}
export type SimulatorEnv = ReturnType<typeof parseSimulatorEnv>;

const modelId = z
  .string()
  .regex(/^[a-zA-Z0-9._-]*$/)
  .max(100)
  .default('');
const ai = z
  .object({
    AI_PROVIDER: z.literal('gemini').default('gemini'),
    GEMINI_API_KEY: z.string().max(512).default(''),
    GEMINI_MODEL: modelId,
    GEMINI_INTERACTIVE_MODEL: modelId,
    GEMINI_COMMENTARY_MODEL: modelId,
    COMMENTARY_AI_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    AI_TIMEOUT_MS: z.coerce.number().int().min(100).max(30000).default(3000),
    AI_RETRIES: z.coerce.number().int().min(0).max(2).default(1),
    AI_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(2),
    AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(64).max(2048).default(256),
    AI_RESPONSE_BYTES: z.coerce.number().int().min(1024).max(65536).default(16384),
    AI_RETRY_BASE_MS: z.coerce.number().int().min(50).max(5000).default(250),
    AI_QUOTA_COOLDOWN_MS: z.coerce.number().int().min(60000).max(86400000).default(86400000),
    COMMENTARY_FALLBACK_BATCH: z.coerce.number().int().min(1).max(100).default(20),
    COMMENTARY_FALLBACK_POLL_MS: z.coerce.number().int().min(100).max(60000).default(250),
    COMMENTARY_POLL_MS: z.coerce.number().int().min(100).max(60000).default(1000),
    COMMENTARY_LEASE_MS: z.coerce.number().int().min(1000).max(300000).default(30000),
    COMMENTARY_RETRY_MAX_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),
    SOCIAL_HISTORY_LIMIT: z.coerce.number().int().min(1).max(100).default(50),
    ASK_RATE_MAX: z.coerce.number().int().min(1).max(30).default(5),
    SOCIAL_REDIS_QUEUE_MAX: z.coerce.number().int().min(1).max(10000).default(100),
    ASK_RATE_WINDOW_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),
  })
  .refine(
    (c) => c.COMMENTARY_LEASE_MS > (c.AI_TIMEOUT_MS + c.AI_RETRY_BASE_MS * 4) * (c.AI_RETRIES + 1),
  );
export function parseAiEnv(input: Record<string, string | undefined>) {
  const result = ai.safeParse(input);
  if (!result.success)
    throw new Error(
      'Invalid AI configuration: ' +
        result.error.issues.map((issue) => issue.path.join('.')).join(', '),
    );
  return result.data;
}
export type AiEnv = ReturnType<typeof parseAiEnv>;
