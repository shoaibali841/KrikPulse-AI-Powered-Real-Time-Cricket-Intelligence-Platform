import { loadRootEnv, parseWorkerEnv } from '@krikpulse/config';
import { createLogger } from '@krikpulse/logger';

const logger = createLogger('worker');
try {
  loadRootEnv();
  const config = parseWorkerEnv(process.env);
  logger.info('worker.started', { environment: config.NODE_ENV, mode: 'idle-foundation' });
  // Keeps the executable available for lifecycle verification; no job polling.
  const keepAlive = setInterval(() => {}, 60_000);
  let stopping = false;
  const shutdown = (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info('shutdown.started', { signal });
    clearInterval(keepAlive);
    logger.info('shutdown.completed');
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
} catch {
  logger.error('startup.failed', { reason: 'Invalid or unreadable configuration' });
  process.exitCode = 1;
}
