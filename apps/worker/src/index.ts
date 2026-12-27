import {
  loadRootEnv,
  parseWorkerEnv,
  parseSimulatorEnv,
  parseDatabaseEnv,
  parseAiEnv,
} from '@krikpulse/config';
import { createDatabase } from '@krikpulse/database';
import { createLogger } from '@krikpulse/logger';
import { runSimulator } from './simulator.js';
import { createGeminiProvider } from '@krikpulse/ai';
import { runCommentary } from './commentary.js';

const logger = createLogger('worker');
let cleanup = async () => {};
let deadline: NodeJS.Timeout | undefined;
try {
  loadRootEnv();
  const env = parseWorkerEnv(process.env);
  const config = parseSimulatorEnv(process.env);
  const db = createDatabase(parseDatabaseEnv(process.env));
  cleanup = () => db.$disconnect();
  const controller = new AbortController();
  const shutdown = (signal: string) => {
    if (controller.signal.aborted) return;
    logger.info('shutdown.started', { signal });
    controller.abort();
    deadline = setTimeout(() => {
      logger.error('shutdown.timeout');
      process.exit(1);
    }, config.WORKER_SHUTDOWN_TIMEOUT_MS);
    deadline.unref();
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  // IPC supports controlled Windows verification; real Linux signals remain separate.
  process.on('message', (message: unknown) => {
    if (message === 'shutdown') shutdown('IPC');
  });
  await db.$connect();
  logger.info('worker.started', { environment: env.NODE_ENV, intervalMs: config.SIM_INTERVAL_MS });
  const aiConfig = parseAiEnv(process.env);
  const commentary = runCommentary(
    db,
    createGeminiProvider(aiConfig, fetch, (reason) =>
      logger.error('ai.request.unavailable', { reason }),
    ),
    aiConfig,
    logger,
    controller.signal,
  );
  try {
    await runSimulator(db, config, logger, controller.signal);
  } finally {
    controller.abort();
    await commentary;
  }
  await cleanup();
  if (deadline) clearTimeout(deadline);
  if (process.connected) process.disconnect();
  logger.info('shutdown.completed');
} catch {
  await cleanup();
  if (deadline) clearTimeout(deadline);
  if (process.connected) process.disconnect();
  logger.error('worker.failed', {
    reason: 'Check configuration, provisioning and database availability',
  });
  process.exitCode = 1;
}
