import { describe, expect, it } from 'vitest';
import {
  applyDelivery,
  matchResult,
  newInnings,
  overs,
  sampleOutcome,
  score,
  validateState,
} from '../../packages/cricket-engine/src/index.js';
import {
  ballEventSchema,
  outcomeSchema,
  sinceQuerySchema,
  type Outcome,
} from '../../packages/contracts/src/index.js';
import { parseSimulatorEnv } from '../../packages/config/src/index.js';

const batting = Array.from({ length: 11 }, (_, i) => `batter-${i}`);
const bowling = Array.from({ length: 5 }, (_, i) => `bowler-${i}`);
const fresh = (max = 120, target: number | null = null) =>
  newInnings(batting, bowling, max, target);
const dot: Outcome = { kind: 'bat', runs: 0 };
describe('deterministic cricket scoring', () => {
  it.each([0, 1, 2, 3, 4, 6] as const)('credits %i bat runs and one legal delivery', (runs) => {
    const before = fresh();
    const snapshot = structuredClone(before);
    const { state, delivery } = applyDelivery(before, { kind: 'bat', runs });
    expect(before).toEqual(snapshot);
    expect(state.runs).toBe(runs);
    expect(state.legalBalls).toBe(1);
    expect(delivery.batRuns).toBe(runs);
    expect(state.striker).toBe(runs % 2 ? 1 : 0);
    expect(delivery.firstOfOver).toBe(true);
  });
  it.each([
    [0, '0.0'],
    [5, '0.5'],
    [6, '1.0'],
    [7, '1.1'],
    [11, '1.5'],
    [12, '2.0'],
  ] as const)('formats %i legal balls as %s', (balls, expected) =>
    expect(overs(balls)).toBe(expected),
  );
  it('calculates run rate from legal balls; zero is unavailable', () => {
    expect(score(fresh()).runRate).toBeNull();
    expect(score({ runs: 11, wickets: 1, legalBalls: 7 }).runRate).toBe(66 / 7);
    expect(() => overs(-1)).toThrow();
    expect(() => overs(1.5)).toThrow();
  });
  it('wides never advance legal position or strike, but start the over', () => {
    const a = applyDelivery(fresh(), { kind: 'wide' });
    const b = applyDelivery(a.state, { kind: 'wide' });
    expect(b.state).toMatchObject({
      runs: 2,
      legalBalls: 0,
      striker: 0,
      physicalBalls: 2,
      extras: { wides: 2 },
    });
    expect(a.delivery.firstOfOver).toBe(true);
    expect(b.delivery.firstOfOver).toBe(false);
    expect(b.delivery.ballInOver).toBe(1);
    expect(b.delivery.physicalDelivery).toBe(2);
  });
  it.each([0, 1, 2, 3, 4, 6] as const)('accounts no-ball plus %i bat runs', (runs) => {
    const { state } = applyDelivery(fresh(), { kind: 'noBall', runs });
    expect(state).toMatchObject({
      runs: runs + 1,
      legalBalls: 0,
      freeHit: true,
      extras: { noBalls: 1 },
    });
  });
  it('carries free hit through wides/no-balls, consumes it on the next legal ball', () => {
    let state = applyDelivery(fresh(), { kind: 'noBall', runs: 0 }).state;
    state = applyDelivery(state, { kind: 'wide' }).state;
    expect(() => applyDelivery(state, { kind: 'wicket', dismissal: 'caught' })).toThrow();
    expect(sampleOutcome(state, () => 0.9).kind).not.toBe('wicket');
    state = applyDelivery(state, dot).state;
    expect(state.freeHit).toBe(false);
    expect(applyDelivery(state, { kind: 'wicket', dismissal: 'bowled' }).state.wickets).toBe(1);
  });
  it.each(['bye', 'legBye'] as const)('credits %s separately and rotates strike', (kind) => {
    const { state, delivery } = applyDelivery(fresh(), { kind, runs: 3 });
    expect(state.runs).toBe(3);
    expect(state.legalBalls).toBe(1);
    expect(state.striker).toBe(1);
    expect(delivery.batRuns).toBe(0);
    expect(state.extras[kind === 'bye' ? 'byes' : 'legByes']).toBe(3);
  });
  it.each(['bowled', 'caught'] as const)('replaces the striker after %s', (dismissal) => {
    const { state, delivery } = applyDelivery(fresh(), { kind: 'wicket', dismissal });
    expect(state).toMatchObject({
      wickets: 1,
      striker: 2,
      nonStriker: 1,
      nextBatter: 3,
      legalBalls: 1,
    });
    expect(delivery.wicket).toEqual({ kind: dismissal, playerId: batting[0] });
  });
  it('changes ends after six legal balls, not six physical deliveries', () => {
    let state = applyDelivery(fresh(), { kind: 'wide' }).state;
    for (let i = 0; i < 5; i++) state = applyDelivery(state, dot).state;
    expect(state.striker).toBe(0);
    const end = applyDelivery(state, { kind: 'bat', runs: 1 });
    expect(end.state.striker).toBe(0); // single plus end change
    expect(end.delivery.overComplete).toBe(true);
    const next = applyDelivery(end.state, dot);
    expect(next.delivery).toMatchObject({
      firstOfOver: true,
      over: 2,
      ballInOver: 1,
      bowlerId: bowling[1],
    });
  });
  it('ends at quota and refuses extra deliveries', () => {
    let state = fresh(6);
    for (let i = 0; i < 6; i++) state = applyDelivery(state, dot).state;
    expect(state.complete).toBe(true);
    expect(() => applyDelivery(state, dot)).toThrow();
  });
  it('ends all-out at ten wickets', () => {
    let state = fresh();
    for (let i = 0; i < 10; i++)
      state = applyDelivery(state, { kind: 'wicket', dismissal: 'bowled' }).state;
    expect(state).toMatchObject({ wickets: 10, complete: true, legalBalls: 10 });
    expect(new Set(state.dismissed).size).toBe(10);
  });
  it('wins on an extra and stops counting subsequent bat runs', () => {
    const { state, delivery } = applyDelivery(fresh(6, 1), { kind: 'noBall', runs: 6 });
    expect(state).toMatchObject({ runs: 1, legalBalls: 0, complete: true });
    expect(delivery.batRuns).toBe(0);
    expect(matchResult(0, state, 'home', 'away')).toEqual({
      kind: 'win',
      winnerTeamId: 'away',
      margin: 10,
      by: 'wickets',
    });
  });
  it('counts a winning boundary in full, but stops completed running at the target', () => {
    expect(applyDelivery(fresh(6, 2), { kind: 'bat', runs: 6 }).state.runs).toBe(6);
    expect(applyDelivery(fresh(6, 2), { kind: 'bat', runs: 3 }).state.runs).toBe(2);
  });
  it.each([0, 1] as const)(
    'returns a tie or defending victory at completed chase total zero (first=%i)',
    (first) => {
      let state = fresh(6, first + 1);
      for (let i = 0; i < 6; i++) state = applyDelivery(state, dot).state;
      expect(matchResult(first, state, 'home', 'away')).toEqual(
        first ? { kind: 'win', winnerTeamId: 'home', margin: 1, by: 'runs' } : { kind: 'tie' },
      );
    },
  );
  it('rejects inconsistent state, outcome combinations and incomplete results', () => {
    expect(() => validateState({ ...fresh(), wickets: 1 })).toThrow();
    expect(() => validateState({ ...fresh(), striker: 1 })).toThrow();
    expect(() => validateState({ ...fresh(), runs: -1 })).toThrow();
    expect(() => newInnings(batting, bowling, 7)).toThrow();
    expect(() => matchResult(0, fresh(6, 1), 'home', 'away')).toThrow();
    expect(outcomeSchema.safeParse({ kind: 'wide', dismissal: 'caught' }).success).toBe(false);
    expect(outcomeSchema.safeParse({ kind: 'bat', runs: 5 }).success).toBe(false);
    expect(
      ballEventSchema.safeParse({ type: 'ball', seq: Number.MAX_SAFE_INTEGER + 1 }).success,
    ).toBe(false);
  });
  it('uses injected randomness deterministically and rejects invalid draws', () => {
    expect(sampleOutcome(fresh(), () => 0)).toEqual(dot);
    expect(sampleOutcome(fresh(), () => 0.999)).toEqual({ kind: 'legBye', runs: 1 });
    for (const value of [-1, 1, NaN, Infinity])
      expect(() => sampleOutcome(fresh(), () => value)).toThrow();
  });
  it.each(['-1', '1.5', '1e2', '01', '', '9007199254740992'])('rejects cursor %s', (since) =>
    expect(sinceQuerySchema.safeParse({ since }).success).toBe(false),
  );
  it('validates simulator cadence and retry bounds', () => {
    expect(parseSimulatorEnv({}).SIM_INTERVAL_MS).toBe(2000);
    expect(() => parseSimulatorEnv({ SIM_INTERVAL_MS: '3000' })).toThrow();
    expect(() =>
      parseSimulatorEnv({ SIM_RETRY_BASE_MS: '3000', SIM_RETRY_MAX_MS: '1000' }),
    ).toThrow();
  });
});
