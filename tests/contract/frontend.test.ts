import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyDelivery, newInnings } from '../../packages/cricket-engine/src/index.js';
import {
  ballEventSchema,
  healthResponseSchema,
  supplementalEventSchema,
  type BallEvent,
  type MatchView,
} from '../../packages/contracts/src/index.js';
import {
  applyBall,
  mergeChat,
  mergeCommentary,
  eligibleOver,
  ballLabel,
  reconnectDelay,
  SequenceGap,
  type MatchState,
} from '../../apps/web/src/lib/match-state.js';
import { api, RequestFailure, failureMessage } from '../../apps/web/src/lib/api.js';
import { publicSchema } from '../../apps/web/src/lib/env.js';

const uuid = '00000000-0000-4000-8000-000000000001';
const nextCycle = '00000000-0000-4000-8000-000000000002';
const match: MatchView = {
  id: 'fixture',
  simulated: true,
  cycleId: null,
  cycleNumber: 0,
  status: 'waiting',
  innings: null,
  teams: [
    { id: 'a', name: 'Test A' },
    { id: 'b', name: 'Test B' },
  ],
  battingTeamId: null,
  score: null,
  target: null,
  lastSeq: 0,
  lastResult: null,
};
const fresh = (): MatchState => ({ match, cursor: 0, balls: [], messages: [], commentary: [] });
function delivery(seq = 1, changes: Partial<BallEvent> = {}): BallEvent {
  const state = newInnings(
    Array.from({ length: 11 }, (_, i) => `bat-${i}`),
    Array.from({ length: 5 }, (_, i) => `bowl-${i}`),
    120,
    null,
  );
  return ballEventSchema.parse({
    ...applyDelivery(state, { kind: 'bat', runs: 2 }).delivery,
    type: 'ball',
    matchId: 'fixture',
    cycleId: uuid,
    inningsId: uuid,
    overId: uuid,
    innings: 1,
    seq,
    recordedAt: '2026-12-27T00:00:00.000Z',
    ...changes,
  });
}
describe('frontend authoritative stream state', () => {
  it('applies a contiguous ball once and keeps the reconnect cursor', () => {
    const ball = delivery(),
      state = applyBall(fresh(), ball, 20);
    expect(state.cursor).toBe(1);
    expect(state.match.score).toEqual(ball.scoreAfter);
    expect(applyBall(state, ball, 20)).toBe(state);
  });
  it('rejects gaps without advancing, then accepts ordered replay', () => {
    let state = applyBall(fresh(), delivery(), 20);
    expect(() => applyBall(state, delivery(3), 20)).toThrow(SequenceGap);
    expect(state.cursor).toBe(1);
    for (const seq of [2, 3]) state = applyBall(state, delivery(seq), 20);
    expect(state.balls.map((b) => b.seq)).toEqual([1, 2, 3]);
  });
  it('rejects cross-match events', () =>
    expect(() => applyBall(fresh(), delivery(1, { matchId: 'other' }), 20)).toThrow('Wrong match'));
  it('retains only bounded history without resetting the cursor', () => {
    let state = fresh();
    for (let seq = 1; seq <= 30; seq++) state = applyBall(state, delivery(seq), 20);
    expect(state.cursor).toBe(30);
    expect(state.balls).toHaveLength(20);
    expect(state.balls[0]?.seq).toBe(11);
  });
  it('resets cycle metadata and score, keeping globally monotonic sequences', () => {
    const initial = applyBall(fresh(), delivery(), 20);
    const next = applyBall(initial, delivery(2, { cycleId: nextCycle }), 20);
    expect(next.match.cycleNumber).toBe(2);
    expect(next.match.target).toBeNull();
    expect(next.match.battingTeamId).toBeNull();
    expect(next.cursor).toBe(2);
  });
  it('uses persisted legal-ball score for a wide and locks that physical over', () => {
    const ball = delivery(1, {
      legal: false,
      batRuns: 0,
      runs: 1,
      extras: { wides: 1, noBalls: 0, byes: 0, legByes: 0 },
      scoreAfter: { runs: 1, wickets: 0, legalBalls: 0, overs: '0.0', runRate: null },
    });
    const state = applyBall(fresh(), ball, 20);
    expect(state.match.score?.overs).toBe('0.0');
    expect(eligibleOver(state)).toEqual({ innings: 1, over: 2 });
    expect(ballLabel(ball)).toBe('1wd');
  });
  it('offers first over before play and pauses at innings completion', () => {
    expect(eligibleOver(fresh())).toEqual({ innings: 1, over: 1 });
    expect(eligibleOver(applyBall(fresh(), delivery(1, { inningsComplete: true }), 20))).toBeNull();
  });
  it('does not invent future overs beyond the official quota', () =>
    expect(eligibleOver(applyBall(fresh(), delivery(1, { over: 20 }), 20))).toBeNull());
  it('deduplicates chat history racing realtime and excludes other matches', () => {
    const message = {
      id: uuid,
      matchId: 'fixture',
      userId: uuid,
      name: 'Test fan',
      text: 'Test text',
      createdAt: '2026-12-27T00:00:00.000Z',
    };
    const event = supplementalEventSchema.parse({ type: 'chat', message });
    expect(event.type).toBe('chat');
    expect(
      mergeChat(
        [message],
        [message, { ...message, id: nextCycle, matchId: 'other' }],
        'fixture',
        20,
      ),
    ).toEqual([message]);
    expect(fresh().cursor).toBe(0);
  });
  it('replaces fallback with newer AI and never downgrades from stale history', () => {
    const fallback = {
      matchId: 'fixture',
      ballSeq: 1,
      text: 'Stored fact',
      source: 'fallback' as const,
      updatedAt: '2026-12-27T00:00:00.000Z',
    };
    const ai = { ...fallback, source: 'ai' as const, updatedAt: '2026-12-27T00:00:01.000Z' };
    const result = mergeCommentary([fallback], [ai], 'fixture', 20);
    expect(result[0]?.source).toBe('ai');
    expect(mergeCommentary(result, [fallback], 'fixture', 20)).toEqual([ai]);
  });
  it('keeps delayed commentary associated with its own ball', () => {
    const item = {
      matchId: 'fixture',
      ballSeq: 50,
      text: 'Stored fact',
      source: 'ai' as const,
      updatedAt: '2026-12-27T00:00:00.000Z',
    };
    const state = applyBall(fresh(), delivery(), 20);
    state.commentary = mergeCommentary([], [item], 'fixture', 20);
    expect(state.commentary.find((c) => c.ballSeq === state.balls[0]?.seq)).toBeUndefined();
    expect(state.cursor).toBe(1);
  });
  it('caps jittered reconnect delays', () => {
    expect(reconnectDelay(0, 500, 15000, 0)).toBe(250);
    expect(reconnectDelay(40, 500, 15000, 1)).toBe(15000);
  });
});
describe('frontend request boundaries', () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([401, 403, 409, 422, 429, 503])(
    'reports HTTP %i without leaking raw responses',
    async (status) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('private upstream text', { status })),
      );
      await expect(api('/test', healthResponseSchema)).rejects.toThrow(
        new RequestFailure(status).message,
      );
      expect(failureMessage(new RequestFailure(status))).not.toContain('private');
    },
  );
  it('validates responses and sends bearer only in the HTTP header', async () => {
    const fetcher = vi.fn(async () => new Response('{"status":"ok"}'));
    vi.stubGlobal('fetch', fetcher);
    expect(
      await api('/ask', healthResponseSchema, {
        token: 'test-only-bearer',
        body: { question: 'test' },
      }),
    ).toEqual({ status: 'ok' });
    const [url, options] = fetcher.mock.calls[0]! as unknown as [URL, RequestInit];
    expect(String(url)).not.toContain('test-only-bearer');
    expect(options.headers).toHaveProperty('Authorization', 'Bearer test-only-bearer');
  });
  it('rejects malformed successes and exposes a safe network message', async () => {
    vi.stubGlobal('fetch', async () => new Response('{"unexpected":true}'));
    await expect(api('/ask', healthResponseSchema)).rejects.toThrow();
    expect(failureMessage(new Error('secret'))).not.toContain('secret');
  });
  it('uses cancellation and never retries an ambiguous chat write', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetcher = vi.fn(async (_url: URL, options: RequestInit) => {
      expect(options.signal?.aborted).toBe(true);
      throw new Error('Aborted');
    });
    vi.stubGlobal('fetch', fetcher);
    await expect(
      api('/chat', healthResponseSchema, { body: { text: 'test' }, signal: controller.signal }),
    ).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('requires secure production endpoints and bounds client retention', () => {
    expect(
      publicSchema(true).safeParse({ NEXT_PUBLIC_API_URL: 'http://example.test' }).success,
    ).toBe(false);
    expect(
      publicSchema(true).safeParse({
        NEXT_PUBLIC_WS_URL: 'wss://example.test/ws',
        NEXT_PUBLIC_HISTORY_LIMIT: '501',
      }).success,
    ).toBe(false);
  });
});
