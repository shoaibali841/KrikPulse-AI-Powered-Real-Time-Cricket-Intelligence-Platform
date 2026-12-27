import { setTimeout as sleep } from 'node:timers/promises';
import type { AiEnv } from '@krikpulse/config';
import type { Logger } from '@krikpulse/logger';
import { type AiProvider, groundedText } from '@krikpulse/ai';
import {
  type PrismaClient,
  claimCommentary,
  finishCommentary,
  deliveryFacts,
  publishCommentaryFallbacks,
} from '@krikpulse/database';

export async function processCommentaryBatch(
  db: PrismaClient,
  provider: AiProvider,
  config: AiEnv,
  signal: AbortSignal,
  matchId?: string,
) {
  if (signal.aborted || !config.COMMENTARY_AI_ENABLED) return;
  const claims = await claimCommentary(
    db,
    config.AI_CONCURRENCY,
    config.COMMENTARY_LEASE_MS,
    matchId,
  );
  await Promise.all(
    claims.map(async (claim) => {
      if (signal.aborted) return;
      const facts = deliveryFacts(claim.event);
      let source: 'ai' | 'fallback' = 'ai';
      let text: string;
      try {
        text = groundedText(facts, await provider.select('commentary', facts), false);
      } catch {
        source = 'fallback';
        text = facts.delivery! + ' ' + facts.score!;
      }
      const retry = Math.min(
        config.COMMENTARY_RETRY_MAX_MS,
        config.AI_RETRY_BASE_MS * 2 ** Math.min(claim.commentaryAttempts, 20),
      );
      if (!signal.aborted) await finishCommentary(db, claim, text, source, retry);
    }),
  );
}
export async function runCommentary(
  db: PrismaClient,
  provider: AiProvider,
  config: AiEnv,
  logger: Logger,
  signal: AbortSignal,
) {
  await Promise.all([
    runFallbacks(db, config, logger, signal),
    runEnrichment(db, provider, config, logger, signal),
  ]);
}

async function runFallbacks(db: PrismaClient, config: AiEnv, logger: Logger, signal: AbortSignal) {
  while (!signal.aborted) {
    try {
      await publishCommentaryFallbacks(db, config.COMMENTARY_FALLBACK_BATCH);
    } catch {
      logger.error('commentary.fallback.failed');
    }
    try {
      await sleep(config.COMMENTARY_FALLBACK_POLL_MS, undefined, { signal });
    } catch {
      if (!signal.aborted) throw new Error('Fallback wait failed');
    }
  }
}

async function runEnrichment(
  db: PrismaClient,
  provider: AiProvider,
  config: AiEnv,
  logger: Logger,
  signal: AbortSignal,
) {
  if (!config.COMMENTARY_AI_ENABLED) return;
  while (!signal.aborted) {
    try {
      await processCommentaryBatch(db, provider, config, signal);
    } catch {
      logger.error('commentary.batch.failed');
    }
    try {
      await sleep(config.COMMENTARY_POLL_MS, undefined, { signal });
    } catch {
      if (!signal.aborted) throw new Error('Commentary wait failed');
    }
  }
}
