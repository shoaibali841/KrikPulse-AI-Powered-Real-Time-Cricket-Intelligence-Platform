import {
  CRICKET,
  inningsStateSchema,
  outcomeSchema,
  type InningsState,
  type Outcome,
  type EngineDelivery,
  type MatchResult,
} from '@krikpulse/contracts';

export function overs(legalBalls: number): string {
  if (!Number.isSafeInteger(legalBalls) || legalBalls < 0)
    throw new Error('Invalid legal ball count');
  return `${Math.floor(legalBalls / CRICKET.ballsPerOver)}.${legalBalls % CRICKET.ballsPerOver}`;
}
export function score(state: Pick<InningsState, 'runs' | 'wickets' | 'legalBalls'>) {
  return {
    runs: state.runs,
    wickets: state.wickets,
    legalBalls: state.legalBalls,
    overs: overs(state.legalBalls),
    runRate: state.legalBalls ? (state.runs * CRICKET.ballsPerOver) / state.legalBalls : null,
  };
}
const emptyExtras = () => ({ wides: 0, noBalls: 0, byes: 0, legByes: 0 });
export function validateState(input: unknown): InningsState {
  const s = inningsStateSchema.parse(input);
  const complete =
    s.legalBalls === s.maxLegalBalls ||
    s.wickets === CRICKET.wickets ||
    (s.target !== null && s.runs >= s.target);
  if (
    new Set([...s.battingOrder, ...s.bowlers]).size !== CRICKET.players + CRICKET.bowlers ||
    new Set(s.dismissed).size !== s.dismissed.length ||
    s.dismissed.length !== s.wickets ||
    s.dismissed.some((id) => !s.battingOrder.includes(id)) ||
    s.striker === s.nonStriker ||
    s.nextBatter !== Math.min(CRICKET.players, s.wickets + 2) ||
    s.striker >= s.nextBatter ||
    s.nonStriker >= s.nextBatter ||
    (!s.complete &&
      [s.battingOrder[s.striker], s.battingOrder[s.nonStriker]].some(
        (id) => id !== undefined && s.dismissed.includes(id),
      )) ||
    s.maxLegalBalls % CRICKET.ballsPerOver !== 0 ||
    s.legalBalls > s.maxLegalBalls ||
    s.physicalBalls < s.legalBalls ||
    s.overPhysicalBalls > s.physicalBalls ||
    s.overPhysicalBalls < s.legalBalls % CRICKET.ballsPerOver ||
    s.runs < Object.values(s.extras).reduce((a, b) => a + b, 0) ||
    s.complete !== complete
  )
    throw new Error('Inconsistent innings state');
  return s;
}
export function newInnings(
  battingOrder: string[],
  bowlers: string[],
  maxLegalBalls = CRICKET.overs * CRICKET.ballsPerOver,
  target: number | null = null,
): InningsState {
  return validateState({
    battingOrder,
    bowlers,
    striker: 0,
    nonStriker: 1,
    nextBatter: 2,
    dismissed: [],
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    physicalBalls: 0,
    overPhysicalBalls: 0,
    maxLegalBalls,
    target,
    extras: emptyExtras(),
    freeHit: false,
    complete: false,
  });
}
export function applyDelivery(
  input: InningsState,
  proposed: Outcome,
): { state: InningsState; delivery: EngineDelivery } {
  const before = validateState(input);
  const outcome = outcomeSchema.parse(proposed);
  if (before.complete) throw new Error('Innings is complete');
  if (before.freeHit && outcome.kind === 'wicket')
    throw new Error('Unsupported free-hit dismissal');
  const state = structuredClone(before);
  const overIndex = Math.floor(before.legalBalls / CRICKET.ballsPerOver);
  const strikerId = before.battingOrder[before.striker];
  const nonStrikerId = before.battingOrder[before.nonStriker];
  const bowlerId = before.bowlers[overIndex % CRICKET.bowlers];
  if (!strikerId || !nonStrikerId || !bowlerId) throw new Error('Missing participant');
  const extras = emptyExtras();
  const legal = outcome.kind !== 'wide' && outcome.kind !== 'noBall';
  let batRuns: number = outcome.kind === 'bat' || outcome.kind === 'noBall' ? outcome.runs : 0;
  let running = outcome.kind === 'bye' || outcome.kind === 'legBye' ? outcome.runs : batRuns;
  const boundary = running === 4 || running === 6;
  if (outcome.kind === 'wide') extras.wides = 1;
  if (outcome.kind === 'noBall') extras.noBalls = 1;
  if (before.target !== null) {
    const needed = before.target - before.runs - extras.wides - extras.noBalls;
    if (needed <= 0) running = 0;
    else if (!boundary) running = Math.min(running, needed);
  }
  if (outcome.kind === 'bat' || outcome.kind === 'noBall') batRuns = running;
  if (outcome.kind === 'bye') extras.byes = running;
  if (outcome.kind === 'legBye') extras.legByes = running;
  const runs = batRuns + Object.values(extras).reduce((a, b) => a + b, 0);
  state.runs += runs;
  for (const key of ['wides', 'noBalls', 'byes', 'legByes'] as const)
    state.extras[key] += extras[key];
  state.physicalBalls++;
  state.overPhysicalBalls++;
  if (legal) state.legalBalls++;
  state.freeHit = outcome.kind === 'noBall' || (!legal && before.freeHit);
  let wicket: EngineDelivery['wicket'] = null;
  if (outcome.kind === 'wicket') {
    wicket = { kind: outcome.dismissal, playerId: strikerId };
    state.wickets++;
    state.dismissed.push(strikerId);
    if (state.wickets < CRICKET.wickets) state.striker = state.nextBatter++;
  } else if (!boundary && running % 2 === 1)
    [state.striker, state.nonStriker] = [state.nonStriker, state.striker];
  const overComplete = legal && state.legalBalls % CRICKET.ballsPerOver === 0;
  if (overComplete) {
    [state.striker, state.nonStriker] = [state.nonStriker, state.striker];
    state.overPhysicalBalls = 0;
  }
  state.complete =
    state.legalBalls === state.maxLegalBalls ||
    state.wickets === CRICKET.wickets ||
    (state.target !== null && state.runs >= state.target);
  validateState(state);
  return {
    state,
    delivery: {
      outcome,
      legal,
      batRuns,
      runs,
      extras,
      wicket,
      strikerId,
      nonStrikerId,
      bowlerId,
      over: overIndex + 1,
      ballInOver: (before.legalBalls % CRICKET.ballsPerOver) + 1,
      physicalDelivery: state.physicalBalls,
      firstOfOver: before.overPhysicalBalls === 0,
      overComplete,
      inningsComplete: state.complete,
      scoreAfter: score(state),
    },
  };
}
export function matchResult(
  firstRuns: number,
  second: InningsState,
  firstTeamId: string,
  secondTeamId: string,
): MatchResult {
  const s = validateState(second);
  if (!s.complete || s.target !== firstRuns + 1)
    throw new Error('Unfinished or inconsistent chase');
  if (s.runs >= s.target)
    return {
      kind: 'win',
      winnerTeamId: secondTeamId,
      margin: CRICKET.wickets - s.wickets,
      by: 'wickets',
    };
  if (s.runs === firstRuns) return { kind: 'tie' };
  return { kind: 'win', winnerTeamId: firstTeamId, margin: firstRuns - s.runs, by: 'runs' };
}
// Simulation distribution, not empirical player ability or forecast probabilities.
const distribution: ReadonlyArray<readonly [Outcome, number]> = [
  [{ kind: 'bat', runs: 0 }, 30],
  [{ kind: 'bat', runs: 1 }, 30],
  [{ kind: 'bat', runs: 2 }, 8],
  [{ kind: 'bat', runs: 3 }, 1],
  [{ kind: 'bat', runs: 4 }, 12],
  [{ kind: 'bat', runs: 6 }, 6],
  [{ kind: 'wicket', dismissal: 'bowled' }, 3],
  [{ kind: 'wicket', dismissal: 'caught' }, 2],
  [{ kind: 'wide' }, 4],
  [{ kind: 'noBall', runs: 0 }, 2],
  [{ kind: 'bye', runs: 1 }, 1],
  [{ kind: 'legBye', runs: 1 }, 1],
];
export function sampleOutcome(state: InningsState, random: () => number): Outcome {
  validateState(state);
  const draw = random();
  if (!Number.isFinite(draw) || draw < 0 || draw >= 1) throw new Error('Invalid random draw');
  const allowed = distribution.filter(([outcome]) => !state.freeHit || outcome.kind !== 'wicket');
  let remaining = draw * allowed.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [outcome, weight] of allowed) {
    remaining -= weight;
    if (remaining < 0) return structuredClone(outcome);
  }
  throw new Error('Invalid distribution');
}
