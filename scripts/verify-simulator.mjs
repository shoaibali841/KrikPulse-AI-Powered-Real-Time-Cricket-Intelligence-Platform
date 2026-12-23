import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseTestDatabaseEnv } from '../packages/config/dist/index.js';
import { createDatabase, provisionMatch, readBalls } from '../packages/database/dist/index.js';
import { demoMetadata } from './demo-data.mjs';

if (existsSync('.env')) loadEnvFile('.env');
const isolated = parseTestDatabaseEnv({ ...process.env, NODE_ENV: 'test' });
const db = createDatabase(isolated);
const children = new Set();
const lines = [];
function start() {
  const child = fork('dist/index.js', [], {
    cwd: 'apps/worker',
    silent: true,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: isolated.DATABASE_URL,
      SIM_INTERVAL_MS: '2000',
    },
  });
  children.add(child);
  let pending = '';
  child.stdout.on('data', (chunk) => {
    pending += chunk.toString();
    const complete = pending.split('\n');
    pending = complete.pop() ?? '';
    for (const line of complete) {
      try {
        lines.push(JSON.parse(line));
      } catch {
        /* Ignore non-JSON startup text. */
      }
    }
  });
  child.stderr.resume(); // Never echo raw infrastructure errors/connection strings.
  child.once('exit', () => children.delete(child));
  return child;
}
async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', (code) => resolve(code)));
  child.send('shutdown');
  const timeout = setTimeout(() => child.kill(), 12000);
  try {
    assert.equal(await exited, 0, 'Worker must shut down cleanly');
  } finally {
    clearTimeout(timeout);
  }
}
function metrics(balls) {
  const intervals = balls
    .slice(1)
    .map((ball, i) => Date.parse(ball.recordedAt) - Date.parse(balls[i].recordedAt));
  return {
    deliveries: balls.length,
    minMs: Math.min(...intervals),
    averageMs: intervals.reduce((sum, n) => sum + n, 0) / intervals.length,
    maxMs: Math.max(...intervals),
    exceeding3000Ms: intervals.filter((n) => n > 3000).length,
    firstSeq: balls[0]?.seq,
    lastSeq: balls.at(-1)?.seq,
    duplicates: balls.length - new Set(balls.map((b) => b.seq)).size,
    missing: balls.length ? balls.at(-1).seq - balls[0].seq + 1 - balls.length : 0,
  };
}
try {
  await provisionMatch(db, demoMetadata);
  const before = await db.match.findUniqueOrThrow({ where: { id: 'demo' } });
  const started = performance.now();
  const first = start();
  const second = start();
  console.log(
    'Observing two real worker processes for 61 seconds in the validated isolated database.',
  );
  await sleep(61000);
  const observationMs = performance.now() - started;
  await Promise.all([stop(first), stop(second)]);
  const balls = await readBalls(db, 'demo', Number(before.lastSeq));
  const cadence = metrics(balls);
  assert.ok(cadence.deliveries >= 20, 'Insufficient committed observations');
  assert.equal(cadence.duplicates, 0);
  assert.equal(cadence.missing, 0);
  const stopped = await db.match.findUniqueOrThrow({ where: { id: 'demo' } });
  await sleep(1500);
  assert.deepEqual(await db.match.findUniqueOrThrow({ where: { id: 'demo' } }), stopped);
  const restarted = start();
  await sleep(5500);
  await stop(restarted);
  const resumed = await readBalls(db, 'demo', Number(stopped.lastSeq));
  assert.ok(resumed.length >= 2);
  assert.equal(resumed[0].seq, Number(stopped.lastSeq) + 1);
  assert.equal(metrics(resumed).missing, 0);
  assert.equal(lines.filter((line) => line.level === 'error').length, 0);
  const report = {
    measuredAt: new Date().toISOString(),
    database: 'validated TEST_DATABASE_URL',
    observationMs,
    cadence,
    timestampMeaning:
      'Database clock_timestamp before commit, read only from committed rows; not PostgreSQL WAL commit timestamps.',
    acknowledgments: lines
      .filter((line) => line.event === 'ball.committed')
      .map(({ seq, time, recordedAt }) => ({ seq, acknowledgedAt: time, recordedAt })),
    restart: {
      stoppedSeq: Number(stopped.lastSeq),
      firstResumedSeq: resumed[0].seq,
      lastResumedSeq: resumed.at(-1).seq,
      gapIncludingIntentionalDowntimeMs:
        Date.parse(resumed[0].recordedAt) - Date.parse(balls.at(-1).recordedAt),
      persistedHeadStableWhileStopped: true,
    },
    workers: {
      concurrent: 2,
      cleanShutdowns: lines.filter((line) => line.event === 'shutdown.completed').length,
      remainingOwned: children.size,
    },
  };
  mkdirSync('.verification', { recursive: true });
  writeFileSync('.verification/codex03-cadence.json', JSON.stringify(report, null, 2) + '\n');
  console.log(
    JSON.stringify({ observationMs, cadence, restart: report.restart, workers: report.workers }),
  );
  assert.equal(cadence.exceeding3000Ms, 0, 'Observed cadence breach; report retained');
} catch {
  console.error('Simulator verification failed; inspect safe evidence and infrastructure health.');
  process.exitCode = 1;
} finally {
  await Promise.all([...children].map(stop));
  await db.$disconnect();
}
