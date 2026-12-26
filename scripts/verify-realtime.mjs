import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { fork } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { parseTestDatabaseEnv, parseSimulatorEnv } from '../packages/config/dist/index.js';
import { createDatabase, provisionMatch } from '../packages/database/dist/index.js';
import { ballEventSchema } from '../packages/contracts/dist/index.js';
import { createLogger } from '../packages/logger/dist/index.js';
import { runSimulator } from '../apps/worker/dist/simulator.js';

// Explicit acceptance harness. Unique fixture, unchanged 2s cadence, real API
// child processes, PG, Redis and native ws. Never runs against DATABASE_URL.
if (existsSync('.env')) loadEnvFile('.env');
const database = parseTestDatabaseEnv({ ...process.env, NODE_ENV: 'test' });
const db = createDatabase(database);
const id = `ws-${randomUUID()}`;
const children = [];
const redisEvidence = new Map();
const clients = [];
const committed = [];
const acknowledgements = new Map();
const latencies = [];
let stoppingClients = false;
let disconnects = 0;
let controller;
let worker;
const report = { fixture: id, clients: 50, instances: 2, windowMs: 60000 };
async function until(check, timeout = 15000) {
  const end = Date.now() + timeout;
  while (!(await check())) {
    if (Date.now() >= end) throw new Error('Acceptance condition timed out');
    await sleep(25);
  }
}
async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
async function api() {
  const port = await freePort();
  let ready = false;
  let failure = false;
  const child = fork('dist/server.js', [], {
    cwd: new URL('../apps/api/', import.meta.url),
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: database.DATABASE_URL,
      API_PORT: String(port),
      JWT_SECRET: randomBytes(32).toString('hex'),
      WS_CHANNEL: `krikpulse:acceptance:${id}`,
    },
  });
  children.push(child);
  let lines = '';
  child.stdout.on('data', (data) => {
    lines += data.toString();
    let index;
    while ((index = lines.indexOf('\n')) >= 0) {
      const line = lines.slice(0, index);
      lines = lines.slice(index + 1);
      try {
        const log = JSON.parse(line);
        if (log.event === 'realtime.metrics')
          redisEvidence.set(child.pid, {
            pid: child.pid,
            notifications: log.notifications,
            active: log.active,
            publisherReady: log.publisherReady,
            subscriberReady: log.subscriberReady,
          });
        if (log.event === 'server.started') ready = true;
        if (log.event === 'startup.failed' || log.event === 'server.failed') failure = true;
      } catch {
        /* No raw process logs/credentials in the report. */
      }
    }
  });
  child.stderr.on('data', () => {});
  child.on('exit', (code) => {
    if (code !== 0) failure = true;
  });
  await until(() => {
    if (failure) throw new Error('API child failed');
    return ready;
  });
  const health = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.json());
  if (JSON.stringify(health) !== JSON.stringify({ status: 'ok' }))
    throw new Error('Health contract changed');
  return { port, child };
}
async function client(port, since = 0, measure = true) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=${id}&since=${since}`);
  const received = [];
  clients.push(socket);
  socket.on('message', (raw) => {
    const event = ballEventSchema.parse(JSON.parse(raw.toString()));
    received.push({ seq: event.seq, time: Date.now() });
    if (measure) latencies.push(Date.now() - Date.parse(event.recordedAt));
  });
  socket.on('close', () => {
    if (!stoppingClients && measure) disconnects++;
  });
  await new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  return { socket, received };
}
const stats = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const percentile = (p) => sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)] ?? null;
  return {
    min: sorted[0] ?? null,
    mean: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    max: sorted.at(-1) ?? null,
    exceeding1000: values.filter((v) => v > 1000).length,
  };
};
try {
  await db.$connect();
  await provisionMatch(db, {
    id,
    teams: [
      {
        key: `${id}-a`,
        name: 'Acceptance A',
        players: Array.from({ length: 11 }, (_, i) => `A ${i}`),
      },
      {
        key: `${id}-b`,
        name: 'Acceptance B',
        players: Array.from({ length: 11 }, (_, i) => `B ${i}`),
      },
    ],
  });
  const first = await api();
  const second = await api();
  const fans = [];
  for (let i = 0; i < 50; i++) fans.push(await client(i < 25 ? first.port : second.port));
  controller = new AbortController();
  const logger = createLogger('acceptance-worker', (line) => {
    const log = JSON.parse(line);
    if (log.event === 'ball.committed') {
      committed.push({ seq: log.seq, recordedAt: log.recordedAt });
      acknowledgements.set(log.seq, Date.now());
    }
  });
  const started = Date.now();
  worker = runSimulator(db, parseSimulatorEnv({}), logger, controller.signal, id);
  // This harness wait is the requested steady-state observation, not accelerated simulation.
  await sleep(report.windowMs);
  controller.abort();
  await worker;
  worker = undefined;
  report.observedMs = Date.now() - started;
  const head = Number((await db.match.findUniqueOrThrow({ where: { id } })).lastSeq);
  await until(() => fans.every((fan) => fan.received.length >= head));
  report.committed = head;
  report.redisInstances = [redisEvidence.get(first.child.pid), redisEvidence.get(second.child.pid)];
  report.expected = head * 50;
  report.actual = fans.reduce((sum, fan) => sum + fan.received.length, 0);
  report.missing = fans.reduce(
    (sum, fan) =>
      sum +
      Array.from({ length: head }, (_, i) => i + 1).filter(
        (seq) => !fan.received.some((e) => e.seq === seq),
      ).length,
    0,
  );
  report.duplicates = fans.reduce(
    (sum, fan) => sum + fan.received.length - new Set(fan.received.map((e) => e.seq)).size,
    0,
  );
  report.outOfOrder = fans.reduce(
    (sum, fan) =>
      sum + fan.received.filter((e, i) => i > 0 && e.seq <= fan.received[i - 1].seq).length,
    0,
  );
  report.unexpectedDisconnects = disconnects;
  report.recordedAtToReceiveMs = stats(latencies);
  report.commitAcknowledgementToReceiveMs = stats(
    fans.flatMap((fan) => fan.received.map((e) => e.time - acknowledgements.get(e.seq))),
  );
  report.cadenceMs = stats(
    committed
      .slice(1)
      .map((e, i) => Date.parse(e.recordedAt) - Date.parse(committed[i].recordedAt)),
  );
  report.sample = ballEventSchema.parse(
    (await db.ball.findUniqueOrThrow({ where: { matchId_seq: { matchId: id, seq: 1n } } })).event,
  );
  stoppingClients = true;
  for (const fan of fans) fan.socket.close();
  // A new connection after the observation replays the actual persisted suffix.
  const since = Math.max(0, head - 10);
  const replay = await client(second.port, since, false);
  await until(() => replay.received.length === head - since);
  report.reconnect = { since, received: replay.received.map((e) => e.seq) };
  replay.socket.close();
  // Restart a real API process, then replay from the same durable cursor.
  first.child.send('shutdown');
  await until(() => first.child.exitCode !== null);
  if (first.child.exitCode !== 0) throw new Error('API shutdown failed');
  const restarted = await api();
  const afterRestart = await client(restarted.port, since, false);
  await until(() => afterRestart.received.length === head - since);
  report.restart = { received: afterRestart.received.map((e) => e.seq) };
  afterRestart.socket.close();
  if (
    report.redisInstances.some(
      (entry) => !entry || entry.notifications < 1 || entry.active !== 25 || !entry.subscriberReady,
    ) ||
    report.missing ||
    report.duplicates ||
    report.outOfOrder ||
    disconnects ||
    report.actual !== report.expected ||
    report.recordedAtToReceiveMs.exceeding1000 ||
    report.cadenceMs.max > 3000 ||
    head < 20
  )
    throw new Error('Load acceptance failed');
  report.result = 'PASS';
} catch (error) {
  report.result = 'FAIL';
  report.error = error instanceof Error ? error.message : 'Unknown acceptance error';
  process.exitCode = 1;
} finally {
  stoppingClients = true;
  controller?.abort();
  if (worker) await worker.catch(() => {});
  for (const socket of clients) socket.terminate();
  for (const child of children) {
    if (child.exitCode === null && child.connected) child.send('shutdown');
    try {
      await until(() => child.exitCode !== null, 15000);
    } catch {
      child.kill();
      report.forcedCleanup = true;
      process.exitCode = 1;
    }
  }
  report.processes = children.map((child) => ({ pid: child.pid, exitCode: child.exitCode }));
  await db.$transaction(async (tx) => {
    await tx.ball.deleteMany({ where: { matchId: id } });
    await tx.over.deleteMany({ where: { innings: { cycle: { matchId: id } } } });
    await tx.innings.deleteMany({ where: { cycle: { matchId: id } } });
    await tx.matchCycle.deleteMany({ where: { matchId: id } });
    await tx.match.deleteMany({ where: { id } });
    await tx.player.deleteMany({ where: { team: { seedKey: { in: [`${id}-a`, `${id}-b`] } } } });
    await tx.team.deleteMany({ where: { seedKey: { in: [`${id}-a`, `${id}-b`] } } });
  });
  await db.$disconnect();
  console.log(JSON.stringify(report, null, 2));
}
