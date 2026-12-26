import {
  CRICKET,
  PREDICTION,
  leaderboardResponseSchema,
  predictionRequestSchema,
} from '@krikpulse/contracts';
import { Prisma, type PrismaClient } from './generated/prisma/client.js';
import { activeInnings, MatchNotFound } from './cricket.js';

export class PredictionConflict extends Error {}
export async function submitPrediction(
  db: PrismaClient,
  matchId: string,
  userId: string,
  input: { innings: number; over: number; bucket: string },
  timeout: number,
) {
  const body = predictionRequestSchema.parse(input);
  return db.$transaction(
    async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT id FROM "Match" WHERE id=${matchId} FOR UPDATE`;
      if (!locked.length) throw new MatchNotFound('Match not found');
      const [clock] = await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS now`;
      if (!clock) throw new Error('Database clock unavailable');
      const { match, cycle, innings } = await activeInnings(tx, matchId, clock.now);
      const last = await tx.over.findFirst({
        where: { inningsId: innings.id },
        orderBy: { number: 'desc' },
      });
      const eligible = (last?.number ?? 0) + 1;
      if (
        body.innings !== innings.number ||
        body.over !== eligible ||
        body.over > match.maxLegalBalls / CRICKET.ballsPerOver
      )
        throw new PredictionConflict(
          'Only the next unstarted over in the active innings is eligible',
        );
      const existing = await tx.prediction.findUnique({
        where: {
          userId_cycleId_innings_over: {
            userId,
            cycleId: cycle.id,
            innings: body.innings,
            over: body.over,
          },
        },
      });
      if (existing) throw new PredictionConflict('A prediction already exists for this over');
      return tx.prediction.create({ data: { userId, cycleId: cycle.id, ...body } });
    },
    { maxWait: timeout, timeout },
  );
}
export async function readLeaderboard(db: PrismaClient, matchId: string) {
  return db.$transaction(
    async (tx) => {
      const match = await tx.match.findUnique({ where: { id: matchId } });
      if (!match) throw new MatchNotFound('Match not found');
      const cycle = await tx.matchCycle.findFirst({
        where: { matchId },
        orderBy: { number: 'desc' },
      });
      if (!cycle)
        return leaderboardResponseSchema.parse({
          cycleId: null,
          version: Number(match.lastSeq),
          entries: [],
        });
      const rows = await tx.$queryRaw<
        Array<{
          userId: string;
          name: string;
          points: bigint;
          predictions: bigint;
          correct: bigint;
          adjacent: bigint;
          incorrect: bigint;
        }>
      >`
      SELECT u.id AS "userId", u.name, SUM(p.points)::bigint AS points,
        COUNT(*) AS predictions,
        COUNT(*) FILTER (WHERE p.points=${PREDICTION.exact}) AS correct,
        COUNT(*) FILTER (WHERE p.points=${PREDICTION.adjacent}) AS adjacent,
        COUNT(*) FILTER (WHERE p.points=${PREDICTION.incorrect}) AS incorrect
      FROM "Prediction" p JOIN "User" u ON u.id=p."userId"
      WHERE p."cycleId"=${cycle.id}::uuid AND p.status='settled'
      GROUP BY u.id,u.name ORDER BY points DESC,u.id ASC`;
      return leaderboardResponseSchema.parse({
        cycleId: cycle.id,
        version: Number(match.lastSeq),
        entries: rows.map((r, i) => ({
          userId: r.userId,
          name: r.name,
          rank: i + 1,
          points: Number(r.points),
          predictions: Number(r.predictions),
          correct: Number(r.correct),
          adjacent: Number(r.adjacent),
          incorrect: Number(r.incorrect),
        })),
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}
