import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  createServer as createTcpServer,
  connect as connectTcp,
  type AddressInfo,
  type Socket,
} from 'node:net';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDatabase,
  provisionMatch,
  advanceMatch,
  claimPublications,
  acknowledgePublication,
  retryPublication,
} from '../../packages/database/src/index.js';
import {
  parseApiEnv,
  parseAuthEnv,
  parseRealtimeEnv,
  parseSimulatorEnv,
  parseTestDatabaseEnv,
} from '../../packages/config/src/index.js';
import {
  ballEventSchema,
  wsQuerySchema,
  type BallEvent,
} from '../../packages/contracts/src/index.js';
import { createLogger } from '../../packages/logger/src/index.js';
import { attachRealtime } from '../../apps/api/src/realtime.js';
import { createAuthLimiter } from '../../apps/api/src/rate-limit.js';

if (existsSync('.env')) loadEnvFile('.env');
const db = createDatabase(parseTestDatabaseEnv(process.env));
const prefix = randomUUID();
const owned: string[] = [];
const sockets: WebSocket[] = [];
const instances: Awaited<ReturnType<typeof instance>>[] = [];
const auth = parseAuthEnv({ ...process.env, JWT_SECRET: randomBytes(32).toString('hex') });
const config = parseRealtimeEnv({
  WS_CHANNEL: `krikpulse:test:${prefix}`,
  WS_HEARTBEAT_MS: '500',
  WS_REPLAY_BATCH: '2',
  WS_REPLAY_BUFFER_EVENTS: '4',
  WS_RECONCILE_MS: '50',
});
const notification = createAuthLimiter(auth, () => {}).redis;
async function waitFor(check: () => boolean | Promise<boolean>, timeout = 6000) {
  const end = Date.now() + timeout;
  while (!(await check())) {
    if (Date.now() >= end) throw new Error('Condition timed out');
    await sleep(20);
  }
}
async function instance(overrides: Record<string, string> = {}) {
  const server = createServer();
  const realtime = attachRealtime(
    server,
    db,
    parseApiEnv({}),
    auth,
    parseRealtimeEnv({
      ...Object.fromEntries(Object.entries(config).map(([k, v]) => [k, String(v)])),
      ...overrides,
    }),
    createLogger('ws-test', () => {}),
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const value = {
    server,
    realtime,
    url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}`,
  };
  instances.push(value);
  await waitFor(() => realtime.snapshot().subscriberReady && realtime.snapshot().publisherReady);
  return value;
}
async function fixture() {
  const id = `${prefix}-${owned.length}`;
  owned.push(id);
  await provisionMatch(db, {
    id,
    maxLegalBalls: 6,
    teams: [
      { key: `${id}-a`, name: 'Test A', players: Array.from({ length: 11 }, (_, i) => `A ${i}`) },
      { key: `${id}-b`, name: 'Test B', players: Array.from({ length: 11 }, (_, i) => `B ${i}`) },
    ],
  });
  return id;
}
async function ball(id: string) {
  await db.match.update({ where: { id }, data: { nextDueAt: new Date(0) } });
  return (await advanceMatch(db, id, parseSimulatorEnv({}), () => ({ kind: 'bat', runs: 0 })))!;
}
async function connect(url: string, id: string, since = 0, autoPong = true) {
  const ws = new WebSocket(`${url}/ws?matchId=${id}&since=${since}`, { autoPong });
  const events: BallEvent[] = [];
  sockets.push(ws);
  ws.on('message', (data) => events.push(ballEventSchema.parse(JSON.parse(data.toString()))));
  await new Promise<void>((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  return { ws, events };
}
async function rejection(url: string, path: string, origin?: string) {
  return new Promise<number>((resolve, reject) => {
    const ws = new WebSocket(url + path, origin ? { origin } : {});
    ws.once('unexpected-response', (_, response) => {
      response.resume();
      ws.terminate();
      resolve(response.statusCode!);
    });
    ws.on('error', () => {});
    ws.once('open', () => {
      ws.terminate();
      reject(new Error('Unexpected accepted upgrade'));
    });
  });
}
let first: Awaited<ReturnType<typeof instance>>;
beforeAll(async () => {
  await db.$connect();
  await notification.connect();
  first = await instance();
});
afterAll(async () => {
  for (const ws of sockets) ws.terminate();
  for (const entry of instances) {
    await entry.realtime.close();
    await new Promise<void>((resolve) => entry.server.close(() => resolve()));
  }
  notification.destroy();
  await db.$transaction(async (tx) => {
    await tx.ball.deleteMany({ where: { matchId: { in: owned } } });
    await tx.over.deleteMany({ where: { innings: { cycle: { matchId: { in: owned } } } } });
    await tx.innings.deleteMany({ where: { cycle: { matchId: { in: owned } } } });
    await tx.matchCycle.deleteMany({ where: { matchId: { in: owned } } });
    await tx.match.deleteMany({ where: { id: { in: owned } } });
    await tx.player.deleteMany({ where: { team: { seedKey: { startsWith: prefix } } } });
    await tx.team.deleteMany({ where: { seedKey: { startsWith: prefix } } });
  });
  await db.$disconnect();
});

describe('native WebSocket integration', () => {
  it.each([
    '/other?matchId=demo',
    '/ws',
    '/ws?matchId=demo&since=-1',
    '/ws?matchId=demo&since=01',
    '/ws?matchId=demo&since=9007199254740992',
    '/ws?matchId=demo&since=0&since=1',
    '/ws?matchId=demo&token=secret-marker',
  ])('rejects %s before upgrade', async (path) => {
    expect(await rejection(first.url, path)).toBe(path.startsWith('/other') ? 404 : 400);
  });
  it('rejects unknown matches, ahead cursors and foreign origins', async () => {
    const id = await fixture();
    expect(await rejection(first.url, `/ws?matchId=${prefix}-missing&since=0`)).toBe(404);
    expect(await rejection(first.url, `/ws?matchId=${id}&since=1`)).toBe(400);
    expect(await rejection(first.url, `/ws?matchId=${id}&since=0`, 'https://foreign.example')).toBe(
      403,
    );
  });
  it('shares ordered replay and live pages across two hubs, reconnects, deduplicates and isolates matches', async () => {
    const id = await fixture();
    const other = await fixture();
    for (let i = 0; i < 9; i++) await ball(id);
    const second = await instance();
    const a = await connect(first.url, id);
    const b = await connect(second.url, id);
    const isolated = await connect(second.url, other);
    await ball(id); // Commit while bounded replay is active.
    await waitFor(() => a.events.length === 10 && b.events.length === 10);
    const expected = Array.from({ length: 10 }, (_, i) => i + 1);
    expect(a.events.map((e) => e.seq)).toEqual(expected);
    expect(b.events.map((e) => e.seq)).toEqual(expected);
    expect(isolated.events).toEqual([]);
    await notification.publish(config.WS_CHANNEL, JSON.stringify({ matchId: id, seq: 10 }));
    await notification.publish(config.WS_CHANNEL, JSON.stringify({ matchId: id, seq: 3 }));
    await sleep(100);
    expect(a.events).toHaveLength(10);
    a.ws.terminate();
    await ball(id);
    await ball(id);
    await ball(id);
    const reconnected = await connect(first.url, id, 10);
    await waitFor(() => reconnected.events.length === 3);
    expect(reconnected.events.map((e) => e.seq)).toEqual([11, 12, 13]);
    expect(reconnected.events[2]!.cycleId).not.toBe(a.events[0]!.cycleId);
    expect(first.realtime.snapshot().duplicates).toBeGreaterThan(0);
    expect(second.realtime.snapshot().notifications).toBeGreaterThan(0);
  });
  it('repairs missing notifications by periodic reconciliation', async () => {
    const privateHub = await instance({ WS_CHANNEL: `krikpulse:silent:${prefix}` });
    const id = await fixture();
    const client = await connect(privateHub.url, id);
    const event = await ball(id);
    // All publishers can claim this row; no assumption about which channel wins.
    await waitFor(() => client.events.length === 1);
    expect(client.events[0]).toEqual(event);
    await privateHub.realtime.close();
  });
  it('wakes a sleeping dispatcher from Redis without waiting for reconciliation', async () => {
    const hub = await instance({ WS_RECONCILE_MS: '10000' });
    const id = await fixture();
    const client = await connect(hub.url, id);
    await sleep(100);
    await ball(id);
    await waitFor(() => client.events.length === 1, 3000);
    expect(hub.realtime.snapshot().notifications).toBeGreaterThan(0);
  });
  it('closes unexpected and oversized client messages', async () => {
    const id = await fixture();
    for (const [data, code] of [
      ['hello', 1008],
      ['x'.repeat(config.WS_MAX_PAYLOAD_BYTES + 1), 1009],
    ] as const) {
      const { ws } = await connect(first.url, id);
      const closed = new Promise<number>((resolve) => ws.once('close', resolve));
      ws.send(data);
      expect(await closed).toBe(code);
    }
  });
  it('terminates missing pongs and removes match references', async () => {
    const alone = await instance({ WS_HEARTBEAT_MS: '100' });
    const { ws } = await connect(alone.url, await fixture(), 0, false);
    await new Promise<void>((resolve) => ws.once('close', () => resolve()));
    await waitFor(() => alone.realtime.snapshot().active === 0);
    expect(alone.realtime.snapshot().matches).toBe(0);
  });
  it('enforces the connection cap', async () => {
    const limited = await instance({ WS_MAX_CONNECTIONS: '1' });
    const id = await fixture();
    await connect(limited.url, id);
    expect(await rejection(limited.url, `/ws?matchId=${id}&since=0`)).toBe(503);
  });
  it('closes a backed-up transport without dropping deliveries for a healthy peer', async () => {
    const limited = await instance({
      WS_MAX_BUFFERED_BYTES: '4096',
      WS_HEARTBEAT_MS: '10000',
      WS_CLOSE_TIMEOUT_MS: '5000',
    });
    const id = await fixture();
    let transport: Socket | undefined;
    limited.server.once('connection', (socket) => {
      transport = socket;
    });
    const slow = await connect(limited.url, id);
    const healthy = await connect(limited.url, id);
    const closed = new Promise<number>((resolve) => slow.ws.once('close', resolve));
    // Deliberately hold writes on this real TCP transport; other fan is unaffected.
    transport!.cork();
    for (let i = 0; i < 8; i++) {
      await ball(id);
      await sleep(60);
    }
    transport!.uncork();
    expect(await closed).toBe(1013);
    await waitFor(() => healthy.events.length === 8);
    expect(limited.realtime.snapshot().slowDisconnects).toBe(1);
  });
  it('validates realtime bounds without echoing secret values', () => {
    expect(() => parseRealtimeEnv({ WS_CHANNEL: 'secret-marker' })).toThrow(
      'Invalid realtime configuration',
    );
    expect(() =>
      parseRealtimeEnv({ WS_REPLAY_BATCH: '5', WS_REPLAY_BUFFER_EVENTS: '2' }),
    ).toThrow();
    expect(wsQuerySchema.safeParse({ matchId: 'demo', since: '1e2' }).success).toBe(false);
  });
});

describe('durable Ball publication', () => {
  it('creates publication intent atomically and preserves it after transaction rollback', async () => {
    const id = await fixture();
    const event = await ball(id);
    await expect(
      db.$transaction(async (tx) => {
        await tx.ball.update({
          where: { matchId_seq: { matchId: id, seq: BigInt(event.seq) } },
          data: { publishAttempts: 123 },
        });
        throw new Error('Rollback fixture');
      }),
    ).rejects.toThrow('Rollback fixture');
    const row = await db.ball.findUniqueOrThrow({
      where: { matchId_seq: { matchId: id, seq: 1n } },
    });
    expect(row.publishAttempts).not.toBe(123);
    await expect(
      db.$transaction(async (tx) => {
        const pending = await tx.ball.create({
          data: {
            matchId: id,
            seq: 2n,
            overId: row.overId,
            recordedAt: new Date(),
            event: { ...event, seq: 2 },
          },
        });
        expect(pending.publishedAt).toBeNull();
        expect(pending.publishAttempts).toBe(0);
        throw new Error('Rollback new intent');
      }),
    ).rejects.toThrow('Rollback new intent');
    expect(await db.ball.count({ where: { matchId: id } })).toBe(1);
    expect(row.nextPublishAt).toBeInstanceOf(Date);
    await waitFor(
      async () =>
        (await db.ball.findUniqueOrThrow({ where: { matchId_seq: { matchId: id, seq: 1n } } }))
          .publishedAt !== null,
    );
  });
  it('fences expired leases, races claimers, retries and recovers abandoned claims', async () => {
    for (const entry of instances) await entry.realtime.close();
    // Pause publication via a future nextPublishAt, then claim using a short SQL transaction.
    const id = await fixture();
    await ball(id);
    await db.ball.update({
      where: { matchId_seq: { matchId: id, seq: 1n } },
      data: {
        publishedAt: null,
        nextPublishAt: new Date(0),
        leaseToken: randomUUID(),
        leaseUntil: new Date(Date.now() + 60000),
      },
    });
    const original = await db.ball.findUniqueOrThrow({
      where: { matchId_seq: { matchId: id, seq: 1n } },
    });
    await db.ball.update({
      where: { matchId_seq: { matchId: id, seq: 1n } },
      data: { leaseUntil: new Date(0) },
    });
    const groups = await Promise.all([
      claimPublications(db, 1, 60000, id),
      claimPublications(db, 1, 60000, id),
    ]);
    const claims = groups.flat().filter((c) => c.matchId === id);
    expect(claims).toHaveLength(1);
    const claim = claims[0]!;
    expect(
      (await acknowledgePublication(db, { ...claim, leaseToken: original.leaseToken! })).count,
    ).toBe(0);
    await retryPublication(db, claim, 0);
    const recovered = (await claimPublications(db, 1, 60000, id)).find((c) => c.matchId === id)!;
    expect(recovered.publishAttempts).toBeGreaterThan(claim.publishAttempts);
    expect((await acknowledgePublication(db, recovered)).count).toBe(1);
  });
  it('continues committed scoring through a real Redis disconnect and reconnects automatically', async () => {
    const upstream = new URL(auth.REDIS_URL);
    const pipes = new Set<Socket>();
    let blocked = false;
    const proxy = createTcpServer((socket) => {
      if (blocked) {
        socket.destroy();
        return;
      }
      const peer = connectTcp({ host: upstream.hostname, port: Number(upstream.port) || 6379 });
      pipes.add(socket);
      pipes.add(peer);
      socket.pipe(peer).pipe(socket);
      for (const stream of [socket, peer]) {
        stream.on('error', () => {});
        stream.on('close', () => {
          pipes.delete(stream);
          socket.destroy();
          peer.destroy();
        });
      }
    });
    await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
    const proxyUrl = new URL(auth.REDIS_URL);
    proxyUrl.hostname = '127.0.0.1';
    proxyUrl.port = String((proxy.address() as AddressInfo).port);
    const server = createServer();
    const realtime = attachRealtime(
      server,
      db,
      parseApiEnv({}),
      { ...auth, REDIS_URL: proxyUrl.href },
      config,
      createLogger('fault', () => {}),
    );
    let client: Awaited<ReturnType<typeof connect>> | undefined;
    try {
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      await waitFor(
        () => realtime.snapshot().subscriberReady && realtime.snapshot().publisherReady,
      );
      const id = await fixture();
      client = await connect(`ws://127.0.0.1:${(server.address() as AddressInfo).port}`, id);
      blocked = true;
      for (const pipe of pipes) pipe.destroy();
      await waitFor(
        () => !realtime.snapshot().publisherReady && !realtime.snapshot().subscriberReady,
      );
      await ball(id);
      await ball(id);
      await waitFor(() => client!.events.length === 2);
      expect(await db.ball.count({ where: { matchId: id, publishedAt: null } })).toBe(2);
      blocked = false;
      await waitFor(
        () => realtime.snapshot().publisherReady && realtime.snapshot().subscriberReady,
      );
      await waitFor(
        async () => (await db.ball.count({ where: { matchId: id, publishedAt: null } })) === 0,
      );
      await ball(id);
      await waitFor(() => client!.events.length === 3);
      expect(client.events.map((event) => event.seq)).toEqual([1, 2, 3]);
      expect(realtime.snapshot().repaired).toBeGreaterThan(0);
      await waitFor(
        async () => (await db.ball.count({ where: { matchId: id, publishedAt: null } })) === 0,
      );
      // Blackhole established test-owned connections to exercise command timeout,
      // persisted retries and bounded queued work, not just reconnect on EOF.
      blocked = true;
      for (const pipe of pipes) pipe.pause();
      await ball(id);
      await waitFor(() => realtime.snapshot().retries > 0, 8000);
      expect(await db.ball.count({ where: { matchId: id, publishedAt: null } })).toBe(1);
      for (const pipe of pipes) pipe.destroy();
      blocked = false;
      await waitFor(
        () => realtime.snapshot().publisherReady && realtime.snapshot().subscriberReady,
      );
      await waitFor(
        async () => (await db.ball.count({ where: { matchId: id, publishedAt: null } })) === 0,
      );
      await waitFor(() => client!.events.length === 4);
      expect(client.events.map((event) => event.seq)).toEqual([1, 2, 3, 4]);
    } finally {
      client?.ws.terminate();
      await realtime.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      for (const pipe of pipes) pipe.destroy();
      await new Promise<void>((resolve) => proxy.close(() => resolve()));
    }
  }, 25000);
});
