import type { SimulatorEnv } from '@krikpulse/config';
import {
  CRICKET,
  ballEventSchema,
  matchIdSchema,
  matchViewSchema,
  resultSchema,
  type BallEvent,
  type InningsState,
  type Outcome,
} from '@krikpulse/contracts';
import {
  applyDelivery,
  matchResult,
  newInnings,
  sampleOutcome,
  score,
  validateState,
} from '@krikpulse/cricket-engine';
import { Prisma, type PrismaClient } from './generated/prisma/client.js';
import { settlePredictions } from './prediction-settlement.js';

export class MatchNotFound extends Error {}
export class InvalidCursor extends Error {}
type Tx = Prisma.TransactionClient;
const json = (value: object): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
async function now(tx: Tx): Promise<Date> {
  const [row] = await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS now`;
  if (!row) throw new Error('Database clock unavailable');
  return row.now;
}

export interface ProvisionInput {
  id: string;
  teams: readonly [
    { key: string; name: string; players: readonly string[] },
    { key: string; name: string; players: readonly string[] },
  ];
  maxLegalBalls?: number;
}
// Explicit provisioning only; never invoked by a server/worker startup or HTTP handler.
export async function provisionMatch(db: PrismaClient, input: ProvisionInput) {
  matchIdSchema.parse(input.id);
  const maxLegalBalls = input.maxLegalBalls ?? CRICKET.overs * CRICKET.ballsPerOver;
  if (
    input.teams[0].key === input.teams[1].key ||
    !Number.isInteger(maxLegalBalls) ||
    maxLegalBalls < 6 ||
    maxLegalBalls > 120 ||
    maxLegalBalls % 6
  )
    throw new Error('Invalid match provisioning');
  for (const team of input.teams) {
    if (
      !team.key ||
      team.key.length > 100 ||
      !team.name ||
      team.name.length > 100 ||
      team.players.length !== CRICKET.players ||
      team.players.some((name) => !name || name.length > 100)
    )
      throw new Error('Invalid team provisioning');
  }
  return db.$transaction(async (tx) => {
    const teamIds: string[] = [];
    for (const metadata of input.teams) {
      const team = await tx.team.upsert({
        where: { seedKey: metadata.key },
        create: { seedKey: metadata.key, name: metadata.name },
        update: {},
      });
      for (const [position, name] of metadata.players.entries()) {
        await tx.player.upsert({
          where: { teamId_position: { teamId: team.id, position } },
          create: { teamId: team.id, position, name },
          update: {},
        });
      }
      teamIds.push(team.id);
    }
    const [homeId, awayId] = teamIds;
    if (!homeId || !awayId) throw new Error('Missing teams');
    const match = await tx.match.upsert({
      where: { id: input.id },
      create: { id: input.id, homeId, awayId, maxLegalBalls },
      update: {},
    });
    if (match.homeId !== homeId || match.awayId !== awayId || match.maxLegalBalls !== maxLegalBalls)
      throw new Error('Existing match metadata differs; progress preserved');
    return match;
  });
}

async function openInnings(
  tx: Tx,
  cycleId: string,
  number: number,
  batting: string[],
  bowling: string[],
  maxLegalBalls: number,
  target: number | null,
) {
  return tx.innings.create({
    data: {
      cycleId,
      number,
      state: json(newInnings(batting, bowling.slice(0, CRICKET.bowlers), maxLegalBalls, target)),
    },
  });
}

// Caller holds the match-row lock; predictions can open the first-over window.
export async function activeInnings(tx: Tx, matchId: string, startedAt: Date) {
  const match = await tx.match.findUniqueOrThrow({
    where: { id: matchId },
    include: {
      home: { include: { players: { orderBy: { position: 'asc' } } } },
      away: { include: { players: { orderBy: { position: 'asc' } } } },
    },
  });
  const home = match.home.players.map((p) => p.id);
  const away = match.away.players.map((p) => p.id);
  let cycle = await tx.matchCycle.findFirst({ where: { matchId }, orderBy: { number: 'desc' } });
  if (!cycle || cycle.completedAt)
    cycle = await tx.matchCycle.create({
      data: { matchId, number: (cycle?.number ?? 0) + 1, startedAt },
    });
  let innings = await tx.innings.findFirst({
    where: { cycleId: cycle.id },
    orderBy: { number: 'desc' },
  });
  if (!innings) innings = await openInnings(tx, cycle.id, 1, home, away, match.maxLegalBalls, null);
  if (innings.completedAt) {
    if (innings.number !== 1) throw new Error('Completed chase without completed cycle');
    innings = await openInnings(
      tx,
      cycle.id,
      2,
      away,
      home,
      match.maxLegalBalls,
      validateState(innings.state).runs + 1,
    );
  }
  return { match, cycle, innings };
}

// The returned event is a committed event: this promise resolves only after COMMIT.
// The due check and all transitions share the same database row lock, across processes.
export async function advanceMatch(
  db: PrismaClient,
  matchId: string,
  config: SimulatorEnv,
  choose: (state: InningsState) => Outcome = (state) => sampleOutcome(state, Math.random),
): Promise<BallEvent | null> {
  return db.$transaction(
    async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT id FROM "Match" WHERE id = ${matchId} FOR UPDATE`;
      if (!locked.length) throw new MatchNotFound('Match not found');
      const match = await tx.match.findUniqueOrThrow({
        where: { id: matchId },
      });
      const startedAt = await now(tx);
      if (match.nextDueAt > startedAt) return null;
      if (match.lastSeq >= BigInt(CRICKET.maxSequence))
        throw new Error('JSON sequence range exhausted');
      const { cycle, innings } = await activeInnings(tx, matchId, startedAt);
      const before = validateState(innings.state);
      const { state, delivery } = applyDelivery(before, choose(structuredClone(before)));
      const seq = match.lastSeq + 1n;
      const recordedAt = await now(tx);
      const over = await tx.over.upsert({
        where: { inningsId_number: { inningsId: innings.id, number: delivery.over } },
        create: {
          inningsId: innings.id,
          number: delivery.over,
          firstSeq: seq,
          lastSeq: seq,
          runs: delivery.runs,
          legalBalls: delivery.legal ? 1 : 0,
          physicalBalls: 1,
          completedAt: delivery.overComplete ? recordedAt : null,
        },
        update: {
          lastSeq: seq,
          runs: { increment: delivery.runs },
          legalBalls: { increment: delivery.legal ? 1 : 0 },
          physicalBalls: { increment: 1 },
          completedAt: delivery.overComplete ? recordedAt : null,
        },
      });
      const event = ballEventSchema.parse({
        ...delivery,
        type: 'ball',
        matchId,
        cycleId: cycle.id,
        inningsId: innings.id,
        overId: over.id,
        innings: innings.number,
        seq: Number(seq),
        recordedAt: recordedAt.toISOString(),
      });
      await tx.ball.create({
        // Claims use PostgreSQL time; Prisma's now() default uses the application clock.
        data: {
          matchId,
          seq,
          overId: over.id,
          recordedAt,
          commentaryNextAt: recordedAt,
          event: json(event),
        },
      });
      await tx.innings.update({
        where: { id: innings.id },
        data: { state: json(state), completedAt: state.complete ? recordedAt : null },
      });
      await settlePredictions(tx, cycle.id, innings.number, over, state.complete, recordedAt);
      if (state.complete && innings.number === 2) {
        const first = await tx.innings.findUniqueOrThrow({
          where: { cycleId_number: { cycleId: cycle.id, number: 1 } },
        });
        const result = matchResult(
          validateState(first.state).runs,
          state,
          match.homeId,
          match.awayId,
        );
        await tx.matchCycle.update({
          where: { id: cycle.id },
          data: { completedAt: recordedAt, result: json(result) },
        });
      }
      await tx.match.update({
        where: { id: matchId },
        data: { lastSeq: seq, nextDueAt: new Date(recordedAt.getTime() + config.SIM_INTERVAL_MS) },
      });
      return event;
    },
    { maxWait: config.SIM_TRANSACTION_TIMEOUT_MS, timeout: config.SIM_TRANSACTION_TIMEOUT_MS },
  );
}

export async function listMatches(db: PrismaClient) {
  return db.$transaction(
    async (tx) => {
      const matches = await tx.match.findMany({
        orderBy: { id: 'asc' },
        include: { home: true, away: true },
      });
      return Promise.all(
        matches.map(async (match) => {
          const cycle = await tx.matchCycle.findFirst({
            where: { matchId: match.id },
            orderBy: { number: 'desc' },
            include: { innings: { orderBy: { number: 'desc' }, take: 1 } },
          });
          const innings = cycle?.innings[0];
          const state = innings ? validateState(innings.state) : null;
          const completed = await tx.matchCycle.findFirst({
            where: { matchId: match.id, completedAt: { not: null } },
            orderBy: { number: 'desc' },
          });
          return matchViewSchema.parse({
            id: match.id,
            simulated: true,
            cycleId: cycle?.id ?? null,
            cycleNumber: cycle?.number ?? 0,
            status: cycle ? 'live' : 'waiting',
            innings: innings?.number ?? null,
            teams: [match.home, match.away].map(({ id, name }) => ({ id, name })),
            battingTeamId: innings ? (innings.number === 1 ? match.homeId : match.awayId) : null,
            score: state ? score(state) : null,
            target: state?.target ?? null,
            lastSeq: Number(match.lastSeq),
            lastResult: completed?.result ? resultSchema.parse(completed.result) : null,
          });
        }),
      );
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}
export async function readBalls(
  db: PrismaClient,
  matchId: string,
  since: number,
): Promise<BallEvent[]> {
  if (!Number.isSafeInteger(since) || since < 0) throw new InvalidCursor('Invalid cursor');
  return db.$transaction(
    async (tx) => {
      const match = await tx.match.findUnique({ where: { id: matchId } });
      if (!match) throw new MatchNotFound('Match not found');
      if (BigInt(since) > match.lastSeq) throw new InvalidCursor('Cursor is ahead of match');
      const rows = await tx.ball.findMany({
        where: { matchId, seq: { gt: BigInt(since), lte: match.lastSeq } },
        orderBy: { seq: 'asc' },
      });
      return rows.map((row) => ballEventSchema.parse(row.event));
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}
