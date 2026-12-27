import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDatabase,
  provisionMatch,
  advanceMatch,
  readBalls,
  listMatches,
} from '../../packages/database/src/index.js';
import {
  parseApiEnv,
  parseAuthEnv,
  parseSimulatorEnv,
  parseTestDatabaseEnv,
} from '../../packages/config/src/index.js';
import {
  matchesResponseSchema,
  ballsResponseSchema,
  type Outcome,
} from '../../packages/contracts/src/index.js';
import {
  applyDelivery,
  newInnings,
  validateState,
} from '../../packages/cricket-engine/src/index.js';
import { createApp } from '../../apps/api/src/app.js';
import { createMatchRouter } from '../../apps/api/src/matches.js';
import { createTokens } from '../../apps/api/src/auth.js';
import { createLogger } from '../../packages/logger/src/index.js';

if (!process.env.TEST_DATABASE_URL && existsSync('.env')) loadEnvFile('.env');
const databaseConfig = parseTestDatabaseEnv(process.env);
const db = createDatabase(databaseConfig);
const peer = createDatabase(databaseConfig);
const prefix = randomUUID();
const owned: string[] = [];
const simulator = parseSimulatorEnv({});
const auth = parseAuthEnv({ ...process.env, JWT_SECRET: randomBytes(32).toString('hex') });
const tokens = createTokens(auth);
const logger = createLogger('cricket-test', () => {});
const app = createApp(
  parseApiEnv({ NODE_ENV: 'test' }),
  logger,
  undefined,
  createMatchRouter(db, auth, simulator),
);
let adminToken: string;
let fanToken: string;
const dot: Outcome = { kind: 'bat', runs: 0 };
async function fixture(maxLegalBalls = 6) {
  const id = `${prefix}-${owned.length}`;
  owned.push(id);
  const input = {
    id,
    maxLegalBalls,
    teams: [
      { key: `${id}-a`, name: 'Test A', players: Array.from({ length: 11 }, (_, i) => `A ${i}`) },
      { key: `${id}-b`, name: 'Test B', players: Array.from({ length: 11 }, (_, i) => `B ${i}`) },
    ] as const,
  };
  await provisionMatch(db, input);
  // These fixtures test delivery behavior, not wall-clock alignment at seed time.
  await due(id);
  return input;
}
// Only owned test fixtures are accelerated; production code never backdates a delivery.
async function due(id: string) {
  await db.match.update({ where: { id }, data: { nextDueAt: new Date(0) } });
}
beforeAll(async () => {
  await db.$connect();
  await peer.$connect();
  for (const role of ['admin', 'fan'] as const) {
    const user = await db.user.create({
      data: {
        email: `${role}@${prefix}.example.test`,
        name: role,
        passwordHash: 'not-a-login-credential',
        role,
      },
    });
    const token = await tokens.issue(user.id);
    if (role === 'admin') adminToken = token;
    else fanToken = token;
  }
});
afterAll(async () => {
  await db.$transaction(async (tx) => {
    await tx.ball.deleteMany({ where: { matchId: { in: owned } } });
    await tx.over.deleteMany({ where: { innings: { cycle: { matchId: { in: owned } } } } });
    await tx.innings.deleteMany({ where: { cycle: { matchId: { in: owned } } } });
    await tx.matchCycle.deleteMany({ where: { matchId: { in: owned } } });
    await tx.match.deleteMany({ where: { id: { in: owned } } });
    await tx.player.deleteMany({ where: { team: { seedKey: { startsWith: prefix } } } });
    await tx.team.deleteMany({ where: { seedKey: { startsWith: prefix } } });
    await tx.user.deleteMany({ where: { email: { endsWith: `@${prefix}.example.test` } } });
  });
  await peer.$disconnect();
  await db.$disconnect();
});
describe('real PostgreSQL cricket persistence', () => {
  it('provisions idempotently without resetting progress', async () => {
    const input = await fixture();
    const first = await advanceMatch(db, input.id, simulator, () => dot);
    const before = await db.match.findUniqueOrThrow({ where: { id: input.id } });
    await provisionMatch(db, input);
    expect(await db.match.findUniqueOrThrow({ where: { id: input.id } })).toEqual(before);
    expect(await db.team.count({ where: { seedKey: { startsWith: input.id } } })).toBe(2);
    expect(await db.player.count({ where: { team: { seedKey: { startsWith: input.id } } } })).toBe(
      22,
    );
    expect((await readBalls(peer, input.id, 0))[0]).toEqual(first);
  });
  it('rolls back new cycle/innings when outcome validation fails, then reuses no committed sequence', async () => {
    const { id } = await fixture();
    await expect(
      advanceMatch(db, id, simulator, () => {
        throw new Error('Injected transaction failure');
      }),
    ).rejects.toThrow();
    expect(await db.matchCycle.count({ where: { matchId: id } })).toBe(0);
    expect(await readBalls(db, id, 0)).toEqual([]);
    expect((await advanceMatch(db, id, simulator, () => dot))?.seq).toBe(1);
  });
  it('serializes two database clients and many simultaneous advances to one due delivery', async () => {
    const { id } = await fixture();
    const attempts = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        advanceMatch(i % 2 ? peer : db, id, simulator, () => ({ kind: 'bat', runs: 1 })),
      ),
    );
    expect(attempts.filter(Boolean)).toHaveLength(1);
    expect(await readBalls(db, id, 0)).toHaveLength(1);
    expect((await listMatches(db)).find((m) => m.id === id)).toMatchObject({
      lastSeq: 1,
      score: { runs: 1, legalBalls: 1 },
    });
  }, 15000);
  it('preserves sequences through innings, tied cycle and next cycle, with replayable state', async () => {
    const { id } = await fixture();
    for (let i = 0; i < 13; i++) {
      await due(id);
      await advanceMatch(db, id, simulator, () => dot);
    }
    const balls = await readBalls(db, id, 0);
    expect(balls.map((b) => b.seq)).toEqual(Array.from({ length: 13 }, (_, i) => i + 1));
    expect(balls[5]).toMatchObject({ innings: 1, inningsComplete: true, overComplete: true });
    expect(balls[6]?.innings).toBe(2);
    expect(balls[11]?.inningsComplete).toBe(true);
    expect(balls[12]?.cycleId).not.toBe(balls[11]?.cycleId);
    const cycles = await db.matchCycle.findMany({
      where: { matchId: id },
      orderBy: { number: 'asc' },
    });
    expect(cycles).toHaveLength(2);
    expect(cycles[0]?.result).toEqual({ kind: 'tie' });
    expect(cycles[1]?.completedAt).toBeNull();
    const innings = await db.innings.findMany({ where: { cycle: { matchId: id } } });
    for (const row of innings) {
      const saved = validateState(row.state);
      let rebuilt = newInnings(
        saved.battingOrder,
        saved.bowlers,
        saved.maxLegalBalls,
        saved.target,
      );
      for (const ball of balls.filter((b) => b.inningsId === row.id))
        rebuilt = applyDelivery(rebuilt, ball.outcome).state;
      expect(rebuilt).toEqual(saved);
    }
    const over = await db.over.findUniqueOrThrow({ where: { id: balls[0]?.overId } });
    expect(over).toMatchObject({
      firstSeq: 1n,
      lastSeq: 6n,
      physicalBalls: 6,
      legalBalls: 6,
      runs: 0,
    });
  });
  it('records illegal first delivery and over totals independently from legal positions', async () => {
    const { id } = await fixture();
    const first = await advanceMatch(db, id, simulator, () => ({ kind: 'wide' }));
    await due(id);
    const next = await advanceMatch(db, id, simulator, () => dot);
    expect(first).toMatchObject({ firstOfOver: true, legal: false, ballInOver: 1 });
    expect(next).toMatchObject({ firstOfOver: false, legal: true, ballInOver: 1 });
    const over = await db.over.findUniqueOrThrow({ where: { id: first?.overId } });
    expect(over).toMatchObject({
      firstSeq: 1n,
      lastSeq: 2n,
      runs: 1,
      physicalBalls: 2,
      legalBalls: 1,
    });
  });
  it('resumes through a fresh client without resetting state', async () => {
    const { id } = await fixture();
    const first = await advanceMatch(db, id, simulator, () => ({ kind: 'bat', runs: 4 }));
    const restarted = createDatabase(databaseConfig);
    try {
      expect(await readBalls(restarted, id, 0)).toEqual([first]);
      await due(id);
      expect(await advanceMatch(restarted, id, simulator, () => dot)).toMatchObject({
        seq: 2,
        scoreAfter: { runs: 4, legalBalls: 2 },
      });
    } finally {
      await restarted.$disconnect();
    }
  });
  it('rejects a duplicate sequence at the database boundary', async () => {
    const { id } = await fixture();
    await advanceMatch(db, id, simulator, () => dot);
    const row = await db.ball.findFirstOrThrow({ where: { matchId: id } });
    await expect(
      db.ball.create({ data: { ...row, event: JSON.parse(JSON.stringify(row.event)) } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });
});
describe('match HTTP contracts and role enforcement', () => {
  it('returns persistent listing and ordered complete suffix with empty head response', async () => {
    const { id } = await fixture();
    await request(app).get(`/api/matches/${id}/balls`).expect(200, { balls: [] });
    for (let i = 0; i < 15; i++) {
      await due(id);
      await advanceMatch(db, id, simulator, () => dot);
    }
    const listing = matchesResponseSchema.parse(
      (await request(app).get('/api/matches').expect(200)).body,
    );
    expect(listing.matches.find((m) => m.id === id)).toMatchObject({
      lastSeq: 15,
      simulated: true,
    });
    const history = ballsResponseSchema.parse(
      (await request(app).get(`/api/matches/${id}/balls?since=2`).expect(200)).body,
    );
    expect(history.balls.map((b) => b.seq)).toEqual(Array.from({ length: 13 }, (_, i) => i + 3));
    await request(app).get(`/api/matches/${id}/balls?since=15`).expect(200, { balls: [] });
    await request(app).get(`/api/matches/${id}/balls?since=16`).expect(400);
  });
  it.each(['-1', '1.2', '1e3', '', '01', '9007199254740992', '0&since=1', '0&limit=1'])(
    'rejects malformed cursor %s',
    async (cursor) => {
      await request(app).get(`/api/matches/unknown/balls?since=${cursor}`).expect(400);
    },
  );
  it('returns 404 for unknown match and preserves health exactly', async () => {
    await request(app).get('/api/matches/unknown/balls?since=0').expect(404);
    await request(app).get('/api/health').expect(200, { status: 'ok' });
  });
  it('requires current database admin role, rejects input and shares worker concurrency', async () => {
    const { id } = await fixture();
    const path = `/api/matches/${id}/simulate`;
    await request(app).post(path).expect(401);
    await request(app).post(path).set('Authorization', `Bearer ${fanToken}`).expect(403);
    await request(app)
      .post(path)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ interval: 1 })
      .expect(400);
    await request(app)
      .post('/api/matches/unknown/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);
    const [response] = await Promise.all([
      request(app).post(path).set('Authorization', `Bearer ${adminToken}`).expect(202),
      advanceMatch(peer, id, simulator, () => dot),
    ]);
    expect(response.body).toEqual({ matchId: id, status: 'running' });
    expect(await readBalls(db, id, 0)).toHaveLength(1);
    await request(app).post(path).set('Authorization', `Bearer ${adminToken}`).expect(202);
    expect(await readBalls(db, id, 0)).toHaveLength(1);
    await db.user.update({
      where: { email: `admin@${prefix}.example.test` },
      data: { role: 'fan' },
    });
    await request(app).post(path).set('Authorization', `Bearer ${adminToken}`).expect(403);
  });
});
