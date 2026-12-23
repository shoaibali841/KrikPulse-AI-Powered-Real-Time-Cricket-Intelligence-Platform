import { setTimeout as sleep } from 'node:timers/promises';
import { CRICKET } from '@krikpulse/contracts';
import { advanceMatch, MatchNotFound, type PrismaClient } from '@krikpulse/database';
import type { SimulatorEnv } from '@krikpulse/config';
import type { Logger } from '@krikpulse/logger';

export async function runSimulator(
  db: PrismaClient,
  config: SimulatorEnv,
  logger: Logger,
  signal: AbortSignal,
  matchId: string = CRICKET.demoId,
) {
  let failures = 0;
  while (!signal.aborted) {
    let delay = config.SIM_POLL_MS;
    try {
      const event = await advanceMatch(db, matchId, config);
      failures = 0;
      if (event)
        logger.info('ball.committed', { matchId, seq: event.seq, recordedAt: event.recordedAt });
    } catch (error) {
      failures++;
      logger.error('simulation.advance_failed', {
        failures,
        missingMatch: error instanceof MatchNotFound,
      });
      if (error instanceof MatchNotFound || failures >= config.SIM_MAX_FAILURES)
        throw new Error('Simulator stopped; check provisioning/database availability', {
          cause: error,
        });
      delay = Math.min(config.SIM_RETRY_MAX_MS, config.SIM_RETRY_BASE_MS * 2 ** (failures - 1));
    }
    try {
      await sleep(delay, undefined, { signal });
    } catch (error) {
      if (!signal.aborted) throw error;
    }
  }
}
