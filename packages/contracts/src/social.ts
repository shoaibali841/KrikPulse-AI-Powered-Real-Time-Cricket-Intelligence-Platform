import { z } from 'zod';
import { matchIdSchema } from './cricket.js';

export const SOCIAL = {
  chatLimit: 5,
  chatWindowMs: 10000,
  textLength: 500,
  questionLength: 500,
  unavailable: 'That information is unavailable in the stored match facts.',
  paths: {
    chat: '/api/matches/:id/chat',
    ask: '/api/matches/:id/ask',
    commentary: '/api/matches/:id/commentary',
  },
} as const;
const text = (maximum: number) =>
  z
    .string()
    .max(maximum * 2)
    .transform((value) => value.normalize('NFKC').trim().replace(/\s+/gu, ' '))
    .pipe(
      z
        .string()
        .min(1)
        .max(maximum)
        .refine((value) =>
          [...value].every((char) => char.codePointAt(0)! >= 32 && char.codePointAt(0)! !== 127),
        ),
    );
export const chatRequestSchema = z.strictObject({ text: text(SOCIAL.textLength) });
export const askRequestSchema = z.strictObject({ question: text(SOCIAL.questionLength) });
export const chatMessageSchema = z.strictObject({
  id: z.uuid(),
  matchId: matchIdSchema,
  userId: z.uuid(),
  name: z.string().max(100),
  text: z.string().max(SOCIAL.textLength),
  createdAt: z.iso.datetime(),
});
export const commentarySchema = z.strictObject({
  matchId: matchIdSchema,
  ballSeq: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  text: z.string().min(1).max(1000),
  source: z.enum(['ai', 'fallback']),
  updatedAt: z.iso.datetime(),
});
export const supplementalEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('chat'), message: chatMessageSchema }),
  z.strictObject({ type: z.literal('commentary'), commentary: commentarySchema }),
]);
export type SupplementalEvent = z.infer<typeof supplementalEventSchema>;
export const updateNotificationSchema = z.strictObject({
  type: z.literal('update'),
  matchId: matchIdSchema,
});
export const moderationSchema = z.strictObject({ allowed: z.boolean() });
export const factSelectionSchema = z.strictObject({
  factIds: z.array(z.string().min(1).max(80)).max(3),
});
