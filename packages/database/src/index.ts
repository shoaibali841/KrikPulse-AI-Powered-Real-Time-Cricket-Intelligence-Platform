import { PrismaPg } from '@prisma/adapter-pg';
import type { DatabaseEnv } from '@krikpulse/config';
import { PrismaClient } from './generated/prisma/client.js';
export { Prisma, PrismaClient } from './generated/prisma/client.js';
export * from './cricket.js';
export * from './publication.js';
export * from './predictions.js';
export * from './social.js';

// One client per process owner, never per request. The owner connects/disconnects.
export function createDatabase(config: DatabaseEnv) {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: config.DATABASE_URL,
      max: config.DATABASE_POOL_MAX,
      connectionTimeoutMillis: config.DATABASE_TIMEOUT_MS,
      statement_timeout: config.DATABASE_TIMEOUT_MS,
      idleTimeoutMillis: config.DATABASE_TIMEOUT_MS,
    }),
  });
}
