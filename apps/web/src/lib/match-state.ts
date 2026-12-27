import { z } from 'zod';
import {
  CRICKET,
  type BallEvent,
  type MatchView,
  chatMessageSchema,
  commentarySchema,
} from '@krikpulse/contracts';

export type Chat = z.infer<typeof chatMessageSchema>;
export type Commentary = z.infer<typeof commentarySchema>;
export interface MatchState {
  match: MatchView;
  cursor: number;
  balls: BallEvent[];
  messages: Chat[];
  commentary: Commentary[];
}
export class SequenceGap extends Error {}
export function applyBall(state: MatchState, ball: BallEvent, limit: number): MatchState {
  if (ball.matchId !== state.match.id) throw new Error('Wrong match');
  if (ball.seq <= state.cursor) return state;
  if (ball.seq !== state.cursor + 1) throw new SequenceGap('Missing delivery');
  const cycleChanged = state.match.cycleId !== ball.cycleId;
  const inningsChanged = cycleChanged || state.match.innings !== ball.innings;
  return {
    ...state,
    cursor: ball.seq,
    balls: [...state.balls, ball].slice(-limit),
    match: {
      ...state.match,
      lastSeq: ball.seq,
      cycleId: ball.cycleId,
      cycleNumber: cycleChanged ? state.match.cycleNumber + 1 : state.match.cycleNumber,
      innings: ball.innings,
      status: 'live',
      score: ball.scoreAfter,
      ...(inningsChanged ? { battingTeamId: null, target: null } : {}),
    },
  };
}
export function mergeChat(old: Chat[], incoming: Chat[], matchId: string, limit: number) {
  return [
    ...new Map(
      [...old, ...incoming].filter((m) => m.matchId === matchId).map((m) => [m.id, m]),
    ).values(),
  ]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    .slice(-limit);
}
export function mergeCommentary(
  old: Commentary[],
  incoming: Commentary[],
  matchId: string,
  limit: number,
) {
  const items = new Map(old.map((c) => [c.ballSeq, c]));
  for (const c of incoming)
    if (c.matchId === matchId) {
      const previous = items.get(c.ballSeq);
      if (
        !previous ||
        c.updatedAt > previous.updatedAt ||
        (c.updatedAt === previous.updatedAt && c.source === 'ai')
      )
        items.set(c.ballSeq, c);
    }
  return [...items.values()]
    .filter((c) => c.matchId === matchId)
    .sort((a, b) => a.ballSeq - b.ballSeq)
    .slice(-limit);
}
export function eligibleOver(state: MatchState) {
  const last = state.balls.at(-1);
  if (last && last.cycleId === state.match.cycleId && last.innings === state.match.innings) {
    if (last.inningsComplete || last.over >= CRICKET.overs) return null;
    return { innings: last.innings, over: last.over + 1 };
  }
  if (!state.match.score || state.match.score.legalBalls === 0) {
    // A zero-legal-ball innings can already contain a wide/no-ball. Wait for its history.
    if (state.match.lastSeq && (!last || last.seq !== state.match.lastSeq)) return null;
    return { innings: state.match.innings ?? 1, over: 1 };
  }
  return null;
}
export function ballLabel(ball: BallEvent) {
  if (ball.wicket) return 'W';
  if (ball.extras.wides) return `${ball.runs}wd`;
  if (ball.extras.noBalls) return `${ball.runs}nb`;
  if (ball.extras.byes) return `${ball.runs}b`;
  if (ball.extras.legByes) return `${ball.runs}lb`;
  return String(ball.runs);
}
export function reconnectDelay(attempt: number, base: number, cap: number, random = Math.random()) {
  return Math.floor(Math.min(cap, base * 2 ** Math.min(attempt, 16)) * (0.5 + random / 2));
}
