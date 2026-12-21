import { createServer } from 'node:http';
import { loadRootEnv, parseApiEnv } from '@krikpulse/config';
import { createLogger } from '@krikpulse/logger';
import { createApp } from './app.js';

const logger = createLogger('api');
try {
  loadRootEnv();
  const config = parseApiEnv(process.env);
  // Explicit HTTP server is the future ws upgrade boundary; no WS protocol yet.
  const server = createServer(createApp(config, logger));
  server.requestTimeout = config.API_REQUEST_TIMEOUT_MS;
  server.headersTimeout = config.API_HEADERS_TIMEOUT_MS;
  let stopping = false;
  const shutdown = (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info('shutdown.started', { signal });
    const deadline = setTimeout(() => {
      logger.error('shutdown.timeout');
      server.closeAllConnections();
      process.exit(1);
    }, config.API_SHUTDOWN_TIMEOUT_MS);
    deadline.unref();
    server.close((error) => {
      clearTimeout(deadline);
      logger.info('shutdown.completed', { success: !error });
      process.exitCode = error ? 1 : 0;
    });
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  server.on('error', (error: NodeJS.ErrnoException) => {
    logger.error('server.failed', { code: error.code ?? 'UNKNOWN' });
    process.exitCode = 1;
  });
  server.listen(config.API_PORT, () => logger.info('server.started', { port: config.API_PORT }));
} catch {
  logger.error('startup.failed', { reason: 'Invalid or unreadable configuration' });
  process.exitCode = 1;
}
