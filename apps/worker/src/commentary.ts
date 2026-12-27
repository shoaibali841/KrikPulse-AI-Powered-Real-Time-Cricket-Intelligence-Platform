import { setTimeout as sleep } from 'node:timers/promises';
import type { AiEnv } from '@krikpulse/config';
import type { Logger } from '@krikpulse/logger';
import { type AiProvider, groundedText } from '@krikpulse/ai';
import {
  type PrismaClient,
  claimCommentary,
  finishCommentary,
  deliveryFacts,
} from '@krikpulse/database';

export async function processCommentaryBatch(
  db: PrismaClient,
  provider: AiProvider,
  config: AiEnv,
  signal: AbortSignal,
  matchId?: string,
) {
  if (signal.aborted) return;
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
