import { randomUUID } from 'node:crypto';
import {
  CRICKET,
  ballEventSchema,
  chatMessageSchema,
  commentarySchema,
  supplementalEventSchema,
  inningsStateSchema,
  resultSchema,
  type SupplementalEvent,
} from '@krikpulse/contracts';
import { Prisma, type PrismaClient } from './generated/prisma/client.js';
import { MatchNotFound } from './cricket.js';

async function appendUpdate(
  tx: Prisma.TransactionClient,
  matchId: string,
  event: SupplementalEvent,
) {
  const head = await tx.match.update({
    where: { id: matchId },
    data: { lastUpdateSeq: { increment: 1 } },
    select: { lastUpdateSeq: true },
  });
  await tx.matchUpdate.create({
    data: {
      matchId,
      seq: head.lastUpdateSeq,
      event: JSON.parse(
        JSON.stringify(supplementalEventSchema.parse(event)),
      ) as Prisma.InputJsonValue,
    },
  });
}
export async function acceptChat(db: PrismaClient, matchId: string, userId: string, text: string) {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<
      Array<{ id: string }>
    >`SELECT id FROM "Match" WHERE id=${matchId} FOR UPDATE`;
    if (!rows.length) throw new MatchNotFound('Match not found');
    const row = await tx.chatMessage.create({
      data: { matchId, userId, text },
      include: { user: { select: { name: true } } },
    });
    const message = chatMessageSchema.parse({
      id: row.id,
      matchId,
      userId,
      text: row.text,
      name: row.user.name,
      createdAt: row.createdAt.toISOString(),
    });
    await appendUpdate(tx, matchId, { type: 'chat', message });
    return message;
  });
}
export async function recentChat(db: PrismaClient, matchId: string, limit: number) {
  const rows = await db.chatMessage.findMany({
    where: { matchId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
    include: { user: { select: { name: true } } },
  });
  return rows.reverse().map((row) =>
    chatMessageSchema.parse({
      id: row.id,
      matchId: row.matchId,
      userId: row.userId,
      name: row.user.name,
      text: row.text,
      createdAt: row.createdAt.toISOString(),
    }),
  );
}
export async function recentCommentary(db: PrismaClient, matchId: string, limit: number) {
  const rows = await db.commentary.findMany({
    where: { matchId },
    orderBy: { ballSeq: 'desc' },
    take: limit,
  });
  return rows.reverse().map((row) =>
    commentarySchema.parse({
      ...row,
      ballSeq: Number(row.ballSeq),
      updatedAt: row.updatedAt.toISOString(),
    }),
  );
}
export function deliveryFacts(input: unknown): Record<string, string> {
  const e = ballEventSchema.parse(input);
  return {
    delivery: `Delivery ${e.seq}: ${e.runs} team runs, ${e.batRuns} off the bat${e.wicket ? `, ${e.wicket.kind} wicket` : ''}.`,
    extras: `Extras: ${e.extras.wides} wides, ${e.extras.noBalls} no-balls, ${e.extras.byes} byes, ${e.extras.legByes} leg-byes.`,
    score: `Innings ${e.innings}: ${e.scoreAfter.runs}/${e.scoreAfter.wickets} after ${e.scoreAfter.overs} overs.`,
    legal: e.legal ? 'This was a legal delivery.' : 'This delivery did not count as a legal ball.',
  };
}
export async function matchFacts(
  db: PrismaClient,
  matchId: string,
): Promise<Record<string, string>> {
  return db.$transaction(
    async (tx) => {
      const match = await tx.match.findUnique({
        where: { id: matchId },
        include: { home: true, away: true },
      });
      if (!match) throw new MatchNotFound('Match not found');
      const facts: Record<string, string> = {
        teams: `${match.home.name} versus ${match.away.name}.`,
      };
      const cycle = await tx.matchCycle.findFirst({
        where: { matchId },
        orderBy: { number: 'desc' },
        include: { innings: { orderBy: { number: 'asc' } } },
      });
      if (!cycle) return { ...facts, status: 'No innings has started yet.' };
      for (const innings of cycle.innings) {
        const state = inningsStateSchema.parse(innings.state);
        facts[`innings${innings.number}`] =
          `Innings ${innings.number}: ${state.runs}/${state.wickets} after ${Math.floor(state.legalBalls / CRICKET.ballsPerOver)}.${state.legalBalls % CRICKET.ballsPerOver} overs.`;
        if (state.target !== null) facts.target = `The chase target is ${state.target} runs.`;
      }
      const current = cycle.innings.at(-1);
      if (current) {
        const state = inningsStateSchema.parse(current.state);
        facts.currentScore = facts[`innings${current.number}`]!;
        facts.runRate = state.legalBalls
          ? `The current run rate is ${Number(((state.runs * CRICKET.ballsPerOver) / state.legalBalls).toFixed(2))}.`
          : 'The run rate is unavailable before a legal ball.';
      }
      if (cycle.result) {
        const result = resultSchema.parse(cycle.result);
        facts.result =
          result.kind === 'tie'
            ? 'The match was tied.'
            : `${result.winnerTeamId === match.homeId ? match.home.name : match.away.name} won by ${result.margin} ${result.by}.`;
      }
      const leaders = await tx.$queryRaw<Array<{ name: string; runs: bigint }>>`
      SELECT p.name,SUM((b.event->>'batRuns')::integer)::bigint AS runs
      FROM "Ball" b JOIN "Over" o ON o.id=b."overId" JOIN "Innings" i ON i.id=o."inningsId"
      JOIN "Player" p ON p.id=(b.event->>'strikerId')::uuid
      WHERE b."matchId"=${matchId} AND i."cycleId"=${cycle.id}::uuid
      GROUP BY p.id,p.name ORDER BY runs DESC,p.id ASC LIMIT 1`;
      if (leaders[0])
        facts.topScorer = `The top scorer in this cycle is ${leaders[0].name} with ${leaders[0].runs} bat runs (ties ordered by player ID).`;
      return facts;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}
export interface CommentaryClaim {
  matchId: string;
  seq: bigint;
  event: Prisma.JsonValue;
  commentaryLease: string;
  commentaryAttempts: number;
}

// Separate from AI leases: a provider call must never hold up initial fallback.
// Match locking serializes this writer with enrichment and supplemental cursors.
export async function publishCommentaryFallbacks(
  db: PrismaClient,
  batch: number,
  matchId?: string,
) {
  const candidates = await db.$queryRaw<Array<{ matchId: string; seq: bigint }>>`
    SELECT b."matchId", b.seq FROM "Ball" b
    WHERE (${matchId ?? null}::text IS NULL OR b."matchId"=${matchId ?? null})
    AND NOT EXISTS (SELECT 1 FROM "Commentary" c WHERE c."matchId"=b."matchId" AND c."ballSeq"=b.seq)
    ORDER BY b."recordedAt" DESC, b."matchId", b.seq DESC LIMIT ${batch}`;
  for (const id of new Set(candidates.map((row) => row.matchId))) {
    await db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Match" WHERE id=${id} FOR UPDATE SKIP LOCKED`;
      if (!locked.length) return;
      const sequences = candidates.filter((row) => row.matchId === id).map((row) => row.seq);
      // Recheck after acquiring the lock: another fallback or AI writer may have won.
      const missing = await tx.$queryRaw<
        Array<{ seq: bigint; event: Prisma.JsonValue; now: Date }>
      >`
        SELECT b.seq,b.event,clock_timestamp() AS now FROM "Ball" b
        WHERE b."matchId"=${id} AND b.seq IN (${Prisma.join(sequences)})
        AND NOT EXISTS (SELECT 1 FROM "Commentary" c WHERE c."matchId"=b."matchId" AND c."ballSeq"=b.seq)
        ORDER BY b.seq`;
      if (!missing.length) return;
      const records = missing.map((row) => {
        const facts = deliveryFacts(row.event);
        return {
          matchId: id,
          ballSeq: row.seq,
          text: facts.delivery! + ' ' + facts.score!,
          source: 'fallback',
          updatedAt: row.now,
        };
      });
      await tx.commentary.createMany({ data: records });
      const head = await tx.match.update({
        where: { id },
        data: { lastUpdateSeq: { increment: records.length } },
        select: { lastUpdateSeq: true },
      });
      await tx.matchUpdate.createMany({
        data: records.map((record, i) => ({
          matchId: id,
          seq: head.lastUpdateSeq - BigInt(records.length - 1 - i),
          event: JSON.parse(
            JSON.stringify(
              supplementalEventSchema.parse({
                type: 'commentary',
                commentary: {
                  ...record,
                  ballSeq: Number(record.ballSeq),
                  updatedAt: record.updatedAt.toISOString(),
                },
              }),
            ),
          ) as Prisma.InputJsonValue,
        })),
      });
    });
  }
}
export function claimCommentary(
  db: PrismaClient,
  batch: number,
  leaseMs: number,
  matchId?: string,
) {
  const token = randomUUID();
  return db.$queryRaw<CommentaryClaim[]>`WITH candidates AS (
    SELECT "matchId",seq FROM "Ball" WHERE NOT "commentaryDone" AND "commentaryNextAt"<=clock_timestamp()
    AND (${matchId ?? null}::text IS NULL OR "matchId"=${matchId ?? null})
    AND ("commentaryLeaseUntil" IS NULL OR "commentaryLeaseUntil"<=clock_timestamp())
    ORDER BY "recordedAt" DESC,"matchId",seq DESC FOR UPDATE SKIP LOCKED LIMIT ${batch}
  ) UPDATE "Ball" b SET "commentaryLease"=${token}::uuid,
    "commentaryLeaseUntil"=clock_timestamp()+${leaseMs}*interval '1 millisecond',
    "commentaryAttempts"=LEAST(b."commentaryAttempts",2147483646)+1 FROM candidates c
    WHERE b."matchId"=c."matchId" AND b.seq=c.seq
    RETURNING b."matchId",b.seq,b.event,b."commentaryLease",b."commentaryAttempts"`;
}
export async function finishCommentary(
  db: PrismaClient,
  claim: CommentaryClaim,
  text: string,
  source: 'ai' | 'fallback',
  retryMs: number,
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Match" WHERE id=${claim.matchId} FOR UPDATE`;
    const updated = await tx.$executeRaw`UPDATE "Ball" SET "commentaryDone"=${source === 'ai'},
      "commentaryLease"=NULL,"commentaryLeaseUntil"=NULL,
      "commentaryNextAt"=clock_timestamp()+${retryMs}*interval '1 millisecond'
      WHERE "matchId"=${claim.matchId} AND seq=${claim.seq} AND "commentaryLease"=${claim.commentaryLease}::uuid AND NOT "commentaryDone"`;
    if (!updated) return false;
    const previous = await tx.commentary.findUnique({
      where: { matchId_ballSeq: { matchId: claim.matchId, ballSeq: claim.seq } },
    });
    if (source === 'fallback' && previous) return true;
    const [clock] = await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS now`;
    if (!clock) throw new Error('Clock unavailable');
    const commentary = commentarySchema.parse({
      matchId: claim.matchId,
      ballSeq: Number(claim.seq),
      text,
      source,
      updatedAt: clock.now.toISOString(),
    });
    await tx.commentary.upsert({
      where: { matchId_ballSeq: { matchId: claim.matchId, ballSeq: claim.seq } },
      create: { ...commentary, ballSeq: claim.seq, updatedAt: clock.now },
      update: { text, source, updatedAt: clock.now },
    });
    await appendUpdate(tx, claim.matchId, { type: 'commentary', commentary });
    return true;
  });
}
