import { createServer } from 'node:http';
import { loadRootEnv, parseApiEnv, parseAuthEnv, parseDatabaseEnv } from '@krikpulse/config';
import { createDatabase } from '@krikpulse/database';
import { createLogger } from '@krikpulse/logger';
import { createApp } from './app.js';
import { createAuthRouter } from './auth.js';
import { createAuthLimiter } from './rate-limit.js';
import { parseSimulatorEnv, parseRealtimeEnv } from '@krikpulse/config';
import { createMatchRouter } from './matches.js';
import { attachRealtime } from './realtime.js';
import { parseAiEnv } from '@krikpulse/config';
import { createGeminiProvider } from '@krikpulse/ai';
import { createSocialRouter, createSocialLimiter } from './social.js';

const logger = createLogger('api');
let cleanup = async () => {};
try {
  loadRootEnv();
  const config = parseApiEnv(process.env);
  const authConfig = parseAuthEnv(process.env);
  const realtimeConfig = parseRealtimeEnv(process.env);
  const aiConfig = parseAiEnv(process.env);
  const provider = createGeminiProvider(aiConfig, fetch, (reason) =>
    logger.error('ai.request.unavailable', { reason }),
  );
  const socialLimiter = createSocialLimiter(authConfig, aiConfig, () =>
    logger.error('social.redis.unavailable'),
  );
  const db = createDatabase(parseDatabaseEnv(process.env));
  const limiter = createAuthLimiter(authConfig, () => logger.error('redis.unavailable'));
  cleanup = async () => {
    if (limiter.redis.isOpen) limiter.redis.destroy();
    if (socialLimiter.redis.isOpen) socialLimiter.redis.destroy();
    await db.$disconnect();
  };
  await db.$connect();
  await limiter.redis.connect();
  void socialLimiter.redis.connect().catch(() => logger.error('social.redis.failed'));
  const authRouter = await createAuthRouter(db, authConfig, limiter.middleware);
  const server = createServer(
    createApp(
      config,
      logger,
      authRouter,
      createMatchRouter(db, authConfig, parseSimulatorEnv(process.env)),
      createSocialRouter(db, authConfig, aiConfig, provider, socialLimiter, (id) =>
        realtime.notify(id),
      ),
    ),
  );
  const realtime = attachRealtime(server, db, config, authConfig, realtimeConfig, logger);
  const closeResources = cleanup;
  cleanup = async () => {
    await realtime.close();
    await closeResources();
  };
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
    // Stop upgraded sockets before waiting for the HTTP server to finish.
    const resources = cleanup();
    server.close((error) => {
      void resources
        .then(() => {
          clearTimeout(deadline);
          logger.info('shutdown.completed', { success: !error });
          process.exitCode = error ? 1 : 0;
          if (process.connected) process.disconnect();
        })
        .catch(() => {
          logger.error('shutdown.failed');
          process.exitCode = 1;
        });
    });
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.on('message', (message: unknown) => {
    if (message === 'shutdown') shutdown('IPC');
  });
  server.on('error', (error: NodeJS.ErrnoException) => {
    logger.error('server.failed', { code: error.code ?? 'UNKNOWN' });
    process.exitCode = 1;
    void cleanup();
  });
  server.listen(config.API_PORT, () => logger.info('server.started', { port: config.API_PORT }));
} catch {
  await cleanup();
  logger.error('startup.failed', { reason: 'Invalid or unreadable configuration' });
  process.exitCode = 1;
}
