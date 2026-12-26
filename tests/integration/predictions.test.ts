import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDatabase,
  provisionMatch,
  advanceMatch,
  submitPrediction,
  readLeaderboard,
  readBalls,
} from '../../packages/database/src/index.js';
import { settlePredictions } from '../../packages/database/src/prediction-settlement.js';
import {
  parseApiEnv,
  parseAuthEnv,
  parseSimulatorEnv,
  parseTestDatabaseEnv,
} from '../../packages/config/src/index.js';
import {
  PREDICTION,
  runsBucket,
  predictionPoints,
  ballEventSchema,
  type Outcome,
} from '../../packages/contracts/src/index.js';
import { createApp } from '../../apps/api/src/app.js';
import { createMatchRouter } from '../../apps/api/src/matches.js';
import { createTokens } from '../../apps/api/src/auth.js';
import { createLogger } from '../../packages/logger/src/index.js';

if (existsSync('.env')) loadEnvFile('.env');
const db = createDatabase(parseTestDatabaseEnv(process.env));
const peer = createDatabase(parseTestDatabaseEnv(process.env));
const prefix = randomUUID();
const owned: string[] = [];
const users: string[] = [];
const tokens: string[] = [];
const simulator = parseSimulatorEnv({});
const auth = parseAuthEnv({ ...process.env, JWT_SECRET: randomBytes(32).toString('hex') });
const app = createApp(
  parseApiEnv({}),
  createLogger('prediction-test', () => {}),
  undefined,
  createMatchRouter(db, auth, simulator),
);
async function fixture(maxLegalBalls = 12) {
  const id = `${prefix}-${owned.length}`;
  owned.push(id);
  await provisionMatch(db, {
    id,
    maxLegalBalls,
    teams: [
      { key: `${id}-a`, name: 'Test A', players: Array.from({ length: 11 }, (_, i) => `A ${i}`) },
      { key: `${id}-b`, name: 'Test B', players: Array.from({ length: 11 }, (_, i) => `B ${i}`) },
    ],
  });
  return id;
}
async function ball(id: string, outcome: Outcome = { kind: 'bat', runs: 0 }) {
  await db.match.update({ where: { id }, data: { nextDueAt: new Date(0) } });
  return (await advanceMatch(db, id, simulator, () => outcome))!;
}
const pick = (id: string, user = 0, over = 1, bucket = '0-5', innings = 1) =>
  submitPrediction(
    db,
    id,
    users[user]!,
    { innings, over, bucket },
    simulator.SIM_TRANSACTION_TIMEOUT_MS,
  );
const post = (id: string, token = tokens[0]) =>
  request(app).post(`/api/matches/${id}/predictions`).set('Authorization', `Bearer ${token}`);
beforeAll(async () => {
  await db.$connect();
  await peer.$connect();
  for (let i = 0; i < 4; i++) {
    const user = await db.user.create({
      data: {
        name: `Fan ${i}`,
        email: `${i}@${prefix}.example.test`,
        passwordHash: 'not-a-login-credential',
        role: i === 3 ? 'admin' : 'fan',
      },
    });
    users.push(user.id);
    tokens.push(await createTokens(auth).issue(user.id));
  }
});
afterAll(async () => {
  await db.$transaction(async (tx) => {
    await tx.prediction.deleteMany({ where: { cycle: { matchId: { in: owned } } } });
    await tx.ball.deleteMany({ where: { matchId: { in: owned } } });
    await tx.over.deleteMany({ where: { innings: { cycle: { matchId: { in: owned } } } } });
    await tx.innings.deleteMany({ where: { cycle: { matchId: { in: owned } } } });
    await tx.matchCycle.deleteMany({ where: { matchId: { in: owned } } });
    await tx.match.deleteMany({ where: { id: { in: owned } } });
    await tx.player.deleteMany({ where: { team: { seedKey: { startsWith: prefix } } } });
    await tx.team.deleteMany({ where: { seedKey: { startsWith: prefix } } });
    await tx.user.deleteMany({ where: { id: { in: users } } });
  });
  await peer.$disconnect();
  await db.$disconnect();
});
describe('persistent predictions', () => {
  it('accepts an authenticated fan and returns only the required public fields', async () => {
    const id = await fixture();
    const response = await post(id).send({ innings: 1, over: 1, bucket: '6-10' });
    expect(response.status).toBe(201);
    expect(response.body.prediction).toMatchObject({ innings: 1, over: 1, bucket: '6-10' });
    expect(
      await peer.prediction.count({
        where: { userId: users[0], cycleId: response.body.prediction.cycleId },
      }),
    ).toBe(1);
    expect((await readLeaderboard(db, id)).entries).toEqual([]);
  });
  it('enforces authentication, fan-only role, current role and strict request validation', async () => {
    const id = await fixture();
    const body = { innings: 1, over: 1, bucket: '0-5' };
    expect((await request(app).post(`/api/matches/${id}/predictions`).send(body)).status).toBe(401);
    expect((await post(id, tokens[3]).send(body)).status).toBe(403);
    await db.user.update({ where: { id: users[2] }, data: { role: 'admin' } });
    expect((await post(id, tokens[2]).send(body)).status).toBe(403);
    await db.user.update({ where: { id: users[2] }, data: { role: 'fan' } });
    for (const invalid of [
      { ...body, bucket: '5-10' },
      { ...body, over: 0 },
      { ...body, over: 21 },
      { ...body, over: 1.5 },
      { ...body, innings: 3 },
      { ...body, userId: users[1] },
      { ...body, cycleId: randomUUID() },
    ])
      expect((await post(id).send(invalid)).status).toBe(400);
    expect((await post(`${prefix}-missing`).send(body)).status).toBe(404);
    expect((await request(app).get(`/api/matches/${prefix}-missing/leaderboard`)).status).toBe(404);
  });
  it('rejects duplicates and concurrent submissions without multiple records', async () => {
    const id = await fixture();
    const body = { innings: 1, over: 1, bucket: '0-5' };
    const results = await Promise.all([post(id).send(body), post(id).send(body)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const row = await db.prediction.findFirstOrThrow({ where: { cycle: { matchId: id } } });
    await expect(
      db.prediction.create({
        data: { userId: row.userId, cycleId: row.cycleId, innings: 1, over: 1, bucket: '11+' },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });
  it.each([{ kind: 'wide' }, { kind: 'noBall', runs: 0 }] as const)(
    'locks at first physical $kind and permits only next unstarted over',
    async (outcome) => {
      const id = await fixture();
      await ball(id, outcome);
      await expect(pick(id)).rejects.toThrow('next unstarted');
      await expect(pick(id, 0, 3)).rejects.toThrow('next unstarted');
      await expect(pick(id, 0, 2)).resolves.toMatchObject({ over: 2, status: 'pending' });
    },
  );
  it('serializes prediction submission against simulator advancement', async () => {
    const id = await fixture();
    await db.match.update({ where: { id }, data: { nextDueAt: new Date(0) } });
    const outcomes = await Promise.allSettled([
      pick(id),
      advanceMatch(peer, id, simulator, () => ({ kind: 'wide' })),
    ]);
    expect(outcomes[1]!.status).toBe('fulfilled');
    expect(await db.ball.count({ where: { matchId: id } })).toBe(1);
    const count = await db.prediction.count({ where: { cycle: { matchId: id } } });
    expect(count).toBe(outcomes[0]!.status === 'fulfilled' ? 1 : 0);
    await expect(pick(id, 1)).rejects.toThrow('next unstarted');
  });
  it.each([
    [5, '0-5'],
    [6, '6-10'],
    [10, '6-10'],
    [11, '11+'],
  ] as const)('settles boundary %i including extras into %s', async (runs, expected) => {
    const id = await fixture();
    for (let i = 0; i < 3; i++) await pick(id, i, 1, PREDICTION.buckets[i]);
    // Wides are genuine physical events; six legal dots close the over.
    for (let i = 0; i < runs; i++) await ball(id, { kind: 'wide' });
    for (let i = 0; i < 6; i++) await ball(id);
    const rows = await db.prediction.findMany({ where: { cycle: { matchId: id } } });
    for (const row of rows)
      expect(row.points).toBe(predictionPoints(row.bucket as typeof expected, expected));
    expect(runsBucket(runs)).toBe(expected);
    expect(rows.every((row) => row.status === 'settled' && row.settledAt !== null)).toBe(true);
  });
  it('scores exact, symmetric adjacent and distant predictions and settles idempotently', async () => {
    expect(
      PREDICTION.buckets.map((a) => PREDICTION.buckets.map((b) => predictionPoints(a, b))),
    ).toEqual([
      [10, 3, 0],
      [3, 10, 3],
      [0, 3, 10],
    ]);
    const id = await fixture();
    const prediction = await pick(id);
    for (let i = 0; i < 6; i++) await ball(id);
    const before = await db.prediction.findUniqueOrThrow({ where: { id: prediction.id } });
    const over = await db.over.findFirstOrThrow({ where: { innings: { cycle: { matchId: id } } } });
    await db.$transaction((tx) =>
      settlePredictions(tx, prediction.cycleId, 1, over, false, new Date()),
    );
    expect(await peer.prediction.findUniqueOrThrow({ where: { id: prediction.id } })).toEqual(
      before,
    );
    expect((await readLeaderboard(peer, id)).entries[0]!.points).toBe(10);
  });
  it('voids partial final over and never-started next-over picks on innings completion', async () => {
    const id = await fixture();
    const first = await pick(id);
    await ball(id, { kind: 'wicket', dismissal: 'bowled' });
    const next = await pick(id, 0, 2);
    for (let i = 1; i < 10; i++) await ball(id, { kind: 'wicket', dismissal: 'bowled' });
    // Over one completed at wicket six; over two ended early at wicket ten.
    expect((await db.prediction.findUniqueOrThrow({ where: { id: first.id } })).status).toBe(
      'settled',
    );
    expect(await db.prediction.findUniqueOrThrow({ where: { id: next.id } })).toMatchObject({
      status: 'void',
      points: 0,
    });
    const chase = await pick(id, 0, 1, '0-5', 2);
    await ball(id);
    const never = await pick(id, 0, 2, '0-5', 2);
    await ball(id, { kind: 'bat', runs: 1 });
    for (const row of [chase, never])
      expect(await db.prediction.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({
        status: 'void',
        points: 0,
      });
    expect(
      await db.prediction.count({ where: { cycleId: first.cycleId, status: 'pending' } }),
    ).toBe(0);
  });
  it('isolates cycles, keeps awards durable, orders ties and supports ball-triggered refresh', async () => {
    const id = await fixture(6);
    const first = await pick(id, 0);
    await pick(id, 1);
    for (let i = 0; i < 6; i++) await ball(id);
    const frame = ballEventSchema.parse((await readBalls(peer, id, 5))[0]);
    expect(frame.overComplete).toBe(true);
    const response = await request(app).get(`/api/matches/${id}/leaderboard`);
    expect(response.status).toBe(200);
    expect(response.body.version).toBe(frame.seq);
    const board = await readLeaderboard(peer, id);
    expect(board.entries.map((e) => e.userId)).toEqual(users.slice(0, 2).sort());
    expect(board.entries.map((e) => [e.rank, e.points, e.correct, e.predictions])).toEqual([
      [1, 10, 1, 1],
      [2, 10, 1, 1],
    ]);
    expect(JSON.stringify(response.body)).not.toMatch(/email|password|token/);
    await ball(id, { kind: 'bat', runs: 1 }); // Complete zero-target chase.
    const second = await pick(id, 0);
    expect(second.cycleId).not.toBe(first.cycleId);
    expect((await readLeaderboard(peer, id)).entries).toEqual([]);
    expect((await db.prediction.findUniqueOrThrow({ where: { id: first.id } })).points).toBe(10);
  });
});
