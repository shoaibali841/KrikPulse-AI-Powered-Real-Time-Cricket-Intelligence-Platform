import { randomUUID } from 'node:crypto';
import type { PrismaClient } from './generated/prisma/client.js';

export interface PublicationClaim {
  matchId: string;
  seq: bigint;
  publishAttempts: number;
  leaseToken: string;
}
// A single statement claims committed rows. SKIP LOCKED permits multiple API
// publishers; lease fencing prevents an expired owner from acknowledging a new claim.
export function claimPublications(
  db: PrismaClient,
  batch: number,
  leaseMs: number,
  matchId?: string,
) {
  const token = randomUUID();
  return db.$queryRaw<PublicationClaim[]>`
    WITH candidates AS (
      SELECT "matchId", "seq" FROM "Ball"
      WHERE "publishedAt" IS NULL AND "nextPublishAt" <= clock_timestamp()
        AND (${matchId ?? null}::text IS NULL OR "matchId" = ${matchId ?? null})
        AND ("leaseUntil" IS NULL OR "leaseUntil" <= clock_timestamp())
      ORDER BY "nextPublishAt", "matchId", "seq"
      FOR UPDATE SKIP LOCKED LIMIT ${batch}
    )
    UPDATE "Ball" b SET "leaseToken" = ${token}::uuid,
      "leaseUntil" = clock_timestamp() + ${leaseMs} * interval '1 millisecond',
      "publishAttempts" = LEAST(b."publishAttempts", 2147483646) + 1
    FROM candidates c WHERE b."matchId" = c."matchId" AND b."seq" = c."seq"
    RETURNING b."matchId", b."seq", b."publishAttempts", b."leaseToken"`;
}
export async function acknowledgePublication(db: PrismaClient, claim: PublicationClaim) {
  return db.ball.updateMany({
    where: {
      matchId: claim.matchId,
      seq: claim.seq,
      leaseToken: claim.leaseToken,
      publishedAt: null,
    },
    data: { publishedAt: new Date(), leaseToken: null, leaseUntil: null },
  });
}
export async function retryPublication(db: PrismaClient, claim: PublicationClaim, delayMs: number) {
  await db.$executeRaw`UPDATE "Ball" SET "leaseToken" = NULL, "leaseUntil" = NULL,
    "nextPublishAt" = clock_timestamp() + ${delayMs} * interval '1 millisecond'
    WHERE "matchId" = ${claim.matchId} AND "seq" = ${claim.seq}
      AND "leaseToken" = ${claim.leaseToken}::uuid AND "publishedAt" IS NULL`;
}
