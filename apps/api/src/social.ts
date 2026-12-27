import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { createClient } from 'redis';
import type { AiEnv, AuthEnv } from '@krikpulse/config';
import { SOCIAL, chatRequestSchema, askRequestSchema, matchIdSchema } from '@krikpulse/contracts';
import {
  type PrismaClient,
  acceptChat,
  recentChat,
  recentCommentary,
  matchFacts,
} from '@krikpulse/database';
import {
  type AiProvider,
  groundedText,
  AiUnavailable,
  deterministicAnswer,
  labelledAnswer,
} from '@krikpulse/ai';
import { authenticate, authorize, createTokens } from './auth.js';
import { HttpError } from './errors.js';

const slidingWindow = `local t=redis.call('TIME')
local now=tonumber(t[1])*1000+math.floor(tonumber(t[2])/1000)
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-tonumber(ARGV[1]))
if redis.call('ZCARD',KEYS[1])>=tonumber(ARGV[2]) then return 0 end
redis.call('ZADD',KEYS[1],now,ARGV[3])
redis.call('PEXPIRE',KEYS[1],ARGV[1])
return 1`;
export function createSocialLimiter(auth: AuthEnv, config: AiEnv, onError: () => void) {
  const redis = createClient({
    url: auth.REDIS_URL,
    disableOfflineQueue: true,
    commandsQueueMaxLength: config.SOCIAL_REDIS_QUEUE_MAX,
    socket: {
      connectTimeout: auth.REDIS_TIMEOUT_MS,
      socketTimeout: auth.REDIS_TIMEOUT_MS,
      reconnectStrategy: (attempt) =>
        Math.min(
          config.AI_RETRY_BASE_MS * 2 ** Math.min(attempt, 8),
          config.COMMENTARY_RETRY_MAX_MS,
        ),
    },
    pingInterval: Math.max(1, Math.floor(auth.REDIS_TIMEOUT_MS / 2)),
  });
  redis.on('error', onError);
  return {
    redis,
    async consume(userId: string, kind: 'chat' | 'ask') {
      try {
        if (!redis.isReady) throw new Error('Unavailable');
        const accepted = await redis
          .withCommandOptions({ timeout: auth.REDIS_TIMEOUT_MS, rejectInFlight: true })
          .eval(slidingWindow, {
            keys: [`krikpulse:social:${kind}:${userId}`],
            arguments: [
              String(kind === 'chat' ? SOCIAL.chatWindowMs : config.ASK_RATE_WINDOW_MS),
              String(kind === 'chat' ? SOCIAL.chatLimit : config.ASK_RATE_MAX),
              randomUUID(),
            ],
          });
        if (accepted !== 1)
          throw new HttpError(429, 'RATE_LIMITED', 'Too many requests; try again later');
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(503, 'SOCIAL_UNAVAILABLE', 'Rate limiting temporarily unavailable');
      }
    },
  };
}
export function createSocialRouter(
  db: PrismaClient,
  auth: AuthEnv,
  config: AiEnv,
  provider: AiProvider,
  limiter: Pick<ReturnType<typeof createSocialLimiter>, 'consume'>,
  notify: (matchId: string) => Promise<void>,
): Router {
  const router = Router();
  async function match(input: unknown) {
    const parsed = matchIdSchema.safeParse(input);
    if (!parsed.success) throw new HttpError(400, 'INVALID_MATCH_ID', 'Invalid match identifier');
    if (!(await db.match.findUnique({ where: { id: parsed.data }, select: { id: true } })))
      throw new HttpError(404, 'MATCH_NOT_FOUND', 'Match not found');
    return parsed.data;
  }
  const identity = authenticate(db, createTokens(auth));
  router.post(SOCIAL.paths.chat, identity, authorize('fan'), async (req, res) => {
    const body = chatRequestSchema.safeParse(req.body);
    if (!body.success || Object.keys(req.query).length)
      throw new HttpError(400, 'INVALID_REQUEST', 'Provide bounded chat text');
    const id = await match(req.params.id);
    await limiter.consume(req.auth!.id, 'chat');
    try {
      if (!(await provider.moderate(body.data.text)))
        throw new HttpError(422, 'CHAT_REJECTED', 'Message rejected by moderation');
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(503, 'MODERATION_UNAVAILABLE', 'Moderation temporarily unavailable');
    }
    const message = await acceptChat(db, id, req.auth!.id, body.data.text);
    await notify(id); // Hint failure is logged by the hub; durable polling still delivers.
    res.status(201).json({ message });
  });
  router.post(SOCIAL.paths.ask, identity, authorize('fan'), async (req, res) => {
    const body = askRequestSchema.safeParse(req.body);
    if (!body.success || Object.keys(req.query).length)
      throw new HttpError(400, 'INVALID_REQUEST', 'Provide a bounded question');
    const id = await match(req.params.id);
    await limiter.consume(req.auth!.id, 'ask');
    const facts = await matchFacts(db, id);
    try {
      const selected = await provider.select('question', facts, body.data.question);
      const text = groundedText(facts, selected, true);
      res.json({ answer: text === SOCIAL.unavailable ? text : labelledAnswer(text, 'ai') });
    } catch {
      const fallback = deterministicAnswer(body.data.question, facts);
      if (fallback !== undefined) {
        res.json({ answer: fallback });
        return;
      }
      throw new HttpError(503, 'AI_UNAVAILABLE', new AiUnavailable().message);
    }
  });
  router.get(SOCIAL.paths.chat, async (req, res) => {
    if (Object.keys(req.query).length)
      throw new HttpError(400, 'INVALID_REQUEST', 'History accepts no query');
    const id = await match(req.params.id);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ messages: await recentChat(db, id, config.SOCIAL_HISTORY_LIMIT) });
  });
  router.get(SOCIAL.paths.commentary, async (req, res) => {
    if (Object.keys(req.query).length)
      throw new HttpError(400, 'INVALID_REQUEST', 'History accepts no query');
    const id = await match(req.params.id);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ commentary: await recentCommentary(db, id, config.SOCIAL_HISTORY_LIMIT) });
  });
  return router;
}
