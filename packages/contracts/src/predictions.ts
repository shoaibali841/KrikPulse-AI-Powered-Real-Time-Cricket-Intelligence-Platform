import { z } from 'zod';
import { CRICKET } from './cricket.js';

export const PREDICTION = {
  buckets: ['0-5', '6-10', '11+'],
  exact: 10,
  adjacent: 3,
  incorrect: 0,
  lowerMaximum: 5,
  middleMaximum: 10,
  paths: { submit: '/api/matches/:id/predictions', leaderboard: '/api/matches/:id/leaderboard' },
} as const;
export const bucketSchema = z.enum(PREDICTION.buckets);
export type PredictionBucket = z.infer<typeof bucketSchema>;
export const predictionRequestSchema = z.strictObject({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(CRICKET.overs),
  bucket: bucketSchema,
});
export const predictionResponseSchema = z.strictObject({
  prediction: z.strictObject({
    id: z.uuid(),
    cycleId: z.uuid(),
    innings: z.number().int(),
    over: z.number().int(),
    bucket: bucketSchema,
  }),
});
export const leaderboardResponseSchema = z.strictObject({
  cycleId: z.uuid().nullable(),
  version: z.number().int().nonnegative().max(CRICKET.maxSequence),
  entries: z.array(
    z.strictObject({
      userId: z.uuid(),
      name: z.string(),
      rank: z.number().int().positive(),
      points: z.number().int().nonnegative(),
      predictions: z.number().int().nonnegative(),
      correct: z.number().int().nonnegative(),
      adjacent: z.number().int().nonnegative(),
      incorrect: z.number().int().nonnegative(),
    }),
  ),
});
export function runsBucket(runs: number): PredictionBucket {
  if (!Number.isSafeInteger(runs) || runs < 0) throw new Error('Invalid over runs');
  return runs <= PREDICTION.lowerMaximum
    ? '0-5'
    : runs <= PREDICTION.middleMaximum
      ? '6-10'
      : '11+';
}
export function predictionPoints(predicted: PredictionBucket, actual: PredictionBucket) {
  const difference = Math.abs(
    PREDICTION.buckets.indexOf(predicted) - PREDICTION.buckets.indexOf(actual),
  );
  return difference === 0
    ? PREDICTION.exact
    : difference === 1
      ? PREDICTION.adjacent
      : PREDICTION.incorrect;
}
