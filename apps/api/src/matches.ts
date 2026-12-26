import { Router } from 'express';
import type { AuthEnv, SimulatorEnv } from '@krikpulse/config';
import {
  MATCH_PATHS,
  matchIdSchema,
  sinceQuerySchema,
  simulateBodySchema,
  simulateResponseSchema,
  matchesResponseSchema,
  ballsResponseSchema,
  PREDICTION,
  predictionRequestSchema,
  predictionResponseSchema,
} from '@krikpulse/contracts';
import {
  advanceMatch,
  listMatches,
  readBalls,
  MatchNotFound,
  InvalidCursor,
  submitPrediction,
  readLeaderboard,
  PredictionConflict,
  type PrismaClient,
} from '@krikpulse/database';
import { authenticate, authorize, createTokens } from './auth.js';
import { HttpError } from './errors.js';

export function createMatchRouter(
  db: PrismaClient,
  auth: AuthEnv,
  simulator: SimulatorEnv,
): Router {
  const router = Router();
  const parseId = (input: unknown) => {
    const parsed = matchIdSchema.safeParse(input);
    if (!parsed.success) throw new HttpError(400, 'INVALID_MATCH_ID', 'Invalid match identifier');
    return parsed.data;
  };
  async function operation<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof MatchNotFound)
        throw new HttpError(404, 'MATCH_NOT_FOUND', 'Match not found');
      if (error instanceof InvalidCursor)
        throw new HttpError(400, 'INVALID_CURSOR', 'Cursor is ahead of match');
      if (error instanceof PredictionConflict)
        throw new HttpError(409, 'PREDICTION_CONFLICT', error.message);
      throw error;
    }
  }
  router.get(MATCH_PATHS.list, async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(matchesResponseSchema.parse({ matches: await listMatches(db) }));
  });
  router.get(MATCH_PATHS.balls, async (req, res) => {
    const id = parseId(req.params.id);
    const parsed = sinceQuerySchema.safeParse(req.query);
    if (!parsed.success)
      throw new HttpError(400, 'INVALID_CURSOR', 'Provide one nonnegative safe integer since');
    res.setHeader('Cache-Control', 'no-store');
    res.json(
      ballsResponseSchema.parse({
        balls: await operation(() => readBalls(db, id, parsed.data.since)),
      }),
    );
  });
  router.post(
    MATCH_PATHS.simulate,
    authenticate(db, createTokens(auth)),
    authorize('admin'),
    async (req, res) => {
      const id = parseId(req.params.id);
      if (!simulateBodySchema.safeParse(req.body).success || Object.keys(req.query).length)
        throw new HttpError(
          400,
          'INVALID_REQUEST',
          'Simulation accepts no configuration or parameters',
        );
      await operation(() => advanceMatch(db, id, simulator));
      res.status(202).json(simulateResponseSchema.parse({ matchId: id, status: 'running' }));
    },
  );
  router.post(
    PREDICTION.paths.submit,
    authenticate(db, createTokens(auth)),
    authorize('fan'),
    async (req, res) => {
      const id = parseId(req.params.id);
      const body = predictionRequestSchema.safeParse(req.body);
      if (!body.success || Object.keys(req.query).length)
        throw new HttpError(400, 'INVALID_REQUEST', 'Provide innings, over and a supported bucket');
      const pick = await operation(() =>
        submitPrediction(db, id, req.auth!.id, body.data, simulator.SIM_TRANSACTION_TIMEOUT_MS),
      );
      res.status(201).json(
        predictionResponseSchema.parse({
          prediction: {
            id: pick.id,
            cycleId: pick.cycleId,
            innings: pick.innings,
            over: pick.over,
            bucket: pick.bucket,
          },
        }),
      );
    },
  );
  router.get(PREDICTION.paths.leaderboard, async (req, res) => {
    const id = parseId(req.params.id);
    if (Object.keys(req.query).length)
      throw new HttpError(400, 'INVALID_REQUEST', 'Leaderboard uses the current cycle');
    res.setHeader('Cache-Control', 'no-store');
    res.json(await operation(() => readLeaderboard(db, id)));
  });
  return router;
}
