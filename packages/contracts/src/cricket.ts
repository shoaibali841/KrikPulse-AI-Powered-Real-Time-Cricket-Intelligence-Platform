import { z } from 'zod';

export const CRICKET = {
  demoId: 'demo',
  ballsPerOver: 6,
  overs: 20,
  players: 11,
  wickets: 10,
  bowlers: 5,
  maxSequence: Number.MAX_SAFE_INTEGER,
} as const;
export const MATCH_PATHS = {
  list: '/api/matches',
  balls: '/api/matches/:id/balls',
  simulate: '/api/matches/:id/simulate',
} as const;
const count = z.number().int().nonnegative().max(CRICKET.maxSequence);
const id = z.string().min(1).max(100);
const batRuns = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(6),
]);
export const outcomeSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('bat'), runs: batRuns }),
  z.strictObject({ kind: z.literal('wide') }),
  z.strictObject({ kind: z.literal('noBall'), runs: batRuns }),
  z.strictObject({ kind: z.enum(['bye', 'legBye']), runs: z.number().int().min(1).max(4) }),
  z.strictObject({ kind: z.literal('wicket'), dismissal: z.enum(['bowled', 'caught']) }),
]);
export const extrasSchema = z.strictObject({
  wides: count,
  noBalls: count,
  byes: count,
  legByes: count,
});
export const inningsStateSchema = z.strictObject({
  battingOrder: z.array(id).length(CRICKET.players),
  bowlers: z.array(id).length(CRICKET.bowlers),
  striker: count.max(10),
  nonStriker: count.max(10),
  nextBatter: count.min(2).max(11),
  dismissed: z.array(id).max(10),
  runs: count,
  wickets: count.max(10),
  legalBalls: count,
  physicalBalls: count,
  overPhysicalBalls: count,
  maxLegalBalls: count.min(6).max(120),
  target: count.positive().nullable(),
  extras: extrasSchema,
  freeHit: z.boolean(),
  complete: z.boolean(),
});
export const scoreSchema = z.strictObject({
  runs: count,
  wickets: count.max(10),
  legalBalls: count,
  overs: z.string().regex(/^\d+\.[0-5]$/),
  runRate: z.number().nonnegative().nullable(),
});
export const resultSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('tie') }),
  z.strictObject({
    kind: z.literal('win'),
    winnerTeamId: id,
    margin: count.positive(),
    by: z.enum(['runs', 'wickets']),
  }),
]);
export const engineDeliverySchema = z.strictObject({
  outcome: outcomeSchema,
  legal: z.boolean(),
  batRuns: count,
  runs: count,
  extras: extrasSchema,
  wicket: z.strictObject({ kind: z.enum(['bowled', 'caught']), playerId: id }).nullable(),
  strikerId: id,
  nonStrikerId: id,
  bowlerId: id,
  over: count.positive(),
  ballInOver: count.min(1).max(6),
  physicalDelivery: count.positive(),
  firstOfOver: z.boolean(),
  overComplete: z.boolean(),
  inningsComplete: z.boolean(),
  scoreAfter: scoreSchema,
});
export const ballEventSchema = engineDeliverySchema.extend({
  type: z.literal('ball'),
  matchId: id,
  cycleId: z.uuid(),
  inningsId: z.uuid(),
  overId: z.uuid(),
  innings: z.union([z.literal(1), z.literal(2)]),
  seq: count.positive(),
  recordedAt: z.iso.datetime(),
});
export const matchViewSchema = z.strictObject({
  id,
  simulated: z.literal(true),
  cycleId: z.uuid().nullable(),
  cycleNumber: count,
  status: z.enum(['waiting', 'live']),
  innings: z.union([z.literal(1), z.literal(2)]).nullable(),
  teams: z.array(z.strictObject({ id, name: z.string() })).length(2),
  battingTeamId: id.nullable(),
  score: scoreSchema.nullable(),
  target: count.positive().nullable(),
  lastSeq: count,
  lastResult: resultSchema.nullable(),
});
export const matchesResponseSchema = z.strictObject({ matches: z.array(matchViewSchema) });
export const ballsResponseSchema = z.strictObject({ balls: z.array(ballEventSchema) });
export const matchIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
export const sinceQuerySchema = z.strictObject({
  since: z
    .string()
    .regex(/^(0|[1-9]\d*)$/)
    .transform(Number)
    .pipe(count)
    .default(0),
});
export const simulateBodySchema = z.union([z.undefined(), z.strictObject({})]);
export const simulateResponseSchema = z.strictObject({ matchId: id, status: z.literal('running') });
export type InningsState = z.infer<typeof inningsStateSchema>;
export type Outcome = z.infer<typeof outcomeSchema>;
export type EngineDelivery = z.infer<typeof engineDeliverySchema>;
export type BallEvent = z.infer<typeof ballEventSchema>;
export type MatchResult = z.infer<typeof resultSchema>;
export type MatchView = z.infer<typeof matchViewSchema>;
