import { z } from 'zod';
import { matchIdSchema, sinceQuerySchema } from './cricket.js';

export const REALTIME = {
  path: '/ws',
  notificationBytes: 256,
  close: { shutdown: 1001, policy: 1008, retry: 1013 },
} as const;
export const wsQuerySchema = z.strictObject({
  matchId: matchIdSchema,
  since: sinceQuerySchema.shape.since,
});
export const ballNotificationSchema = z.strictObject({
  matchId: matchIdSchema,
  seq: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});
