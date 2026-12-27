'use client';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import {
  matchesResponseSchema,
  ballsResponseSchema,
  ballEventSchema,
  supplementalEventSchema,
  chatMessageSchema,
  commentarySchema,
  leaderboardResponseSchema,
} from '@krikpulse/contracts';
import { api, matchPath, failureMessage } from './api';
import { publicEnv } from './env';
import {
  applyBall,
  mergeChat,
  mergeCommentary,
  reconnectDelay,
  type MatchState,
  type Chat,
} from './match-state';

export type Connection =
  'connecting' | 'live' | 'reconnecting' | 'offline' | 'synchronization failure';
type Board = z.infer<typeof leaderboardResponseSchema>;
export function useMatch(id: string) {
  const [state, setState] = useState<MatchState | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [error, setError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [historyReady, setHistoryReady] = useState(false);
  const [board, setBoard] = useState<Board | null>(null);
  const [boardError, setBoardError] = useState('');
  const stateRef = useRef<MatchState | null>(null);
  const refreshRef = useRef<() => void>(() => {});
  const addChat = (message: Chat) => {
    const current = stateRef.current;
    if (!current || message.matchId !== id) return;
    const next = {
      ...current,
      messages: mergeChat(current.messages, [message], id, publicEnv.NEXT_PUBLIC_HISTORY_LIMIT),
    };
    stateRef.current = next;
    setState(next);
  };
  useEffect(() => {
    let disposed = false,
      socket: WebSocket | undefined,
      timer: ReturnType<typeof setTimeout> | undefined;
    let handshake: ReturnType<typeof setTimeout> | undefined,
      attempt = 0,
      boardBusy = false,
      boardAgain = false,
      metadataBusy = false,
      metadataAgain = false;
    const abort = new AbortController();
    const limit = publicEnv.NEXT_PUBLIC_HISTORY_LIMIT;
    const commit = (next: MatchState) => {
      if (!disposed) {
        stateRef.current = next;
        setState(next);
      }
    };
    const get = <T>(path: string, schema: z.ZodType<T>) =>
      api(path, schema, { signal: abort.signal });
    async function leaderboard() {
      if (disposed) return;
      if (boardBusy) {
        boardAgain = true;
        return;
      }
      boardBusy = true;
      try {
        const result = await get(matchPath(id, 'leaderboard'), leaderboardResponseSchema);
        if (!disposed && result.cycleId === stateRef.current?.match.cycleId) {
          setBoard((old) =>
            !old || old.cycleId !== result.cycleId || old.version <= result.version ? result : old,
          );
          setBoardError('');
        }
      } catch (e) {
        if (!disposed) setBoardError(failureMessage(e));
      } finally {
        boardBusy = false;
        if (boardAgain) {
          boardAgain = false;
          void leaderboard();
        }
      }
    }
    function accept(input: unknown) {
      const ball = ballEventSchema.parse(input);
      const current = stateRef.current;
      if (!current || disposed) return;
      const next = applyBall(current, ball, limit);
      if (next === current) return;
      commit(next);
      if (
        current.match.cycleId !== ball.cycleId ||
        current.match.innings !== ball.innings ||
        ball.inningsComplete
      )
        void metadata();
      if (current.match.cycleId !== ball.cycleId || ball.overComplete || ball.inningsComplete)
        void leaderboard();
    }
    async function backfill() {
      const cursor = stateRef.current?.cursor ?? 0;
      const result = await get(matchPath(id, `balls?since=${cursor}`), ballsResponseSchema);
      if (!disposed) for (const ball of result.balls) accept(ball);
    }
    async function metadata() {
      if (metadataBusy) {
        metadataAgain = true;
        return;
      }
      metadataBusy = true;
      try {
        const result = await get('/api/matches', matchesResponseSchema);
        const match = result.matches.find((m) => m.id === id);
        if (!match) throw new Error('Match unavailable');
        if (match.lastSeq > (stateRef.current?.cursor ?? 0)) await backfill();
        const current = stateRef.current;
        if (current && current.cursor === match.lastSeq) commit({ ...current, match });
      } catch (e) {
        if (!disposed) setError(failureMessage(e));
      } finally {
        metadataBusy = false;
        if (metadataAgain && !disposed) {
          metadataAgain = false;
          void metadata();
        }
      }
    }
    async function histories() {
      const results = await Promise.allSettled([
        get(matchPath(id, 'chat'), z.strictObject({ messages: z.array(chatMessageSchema) })),
        get(matchPath(id, 'commentary'), z.strictObject({ commentary: z.array(commentarySchema) })),
      ]);
      const current = stateRef.current;
      if (disposed || !current) return;
      const [chat, commentary] = results;
      commit({
        ...current,
        messages:
          chat.status === 'fulfilled'
            ? mergeChat(current.messages, chat.value.messages, id, limit)
            : current.messages,
        commentary:
          commentary.status === 'fulfilled'
            ? mergeCommentary(current.commentary, commentary.value.commentary, id, limit)
            : current.commentary,
      });
      setHistoryReady(true);
      setHistoryError(
        results.some((r) => r.status === 'rejected')
          ? 'Recent chat or commentary could not be loaded. Reconnect to retry.'
          : '',
      );
    }
    function reconnect() {
      if (disposed) return;
      clearTimeout(handshake);
      if (!navigator.onLine) {
        setConnection('offline');
        return;
      }
      setConnection('reconnecting');
      clearTimeout(timer);
      timer = setTimeout(
        connect,
        reconnectDelay(
          attempt++,
          publicEnv.NEXT_PUBLIC_RECONNECT_BASE_MS,
          publicEnv.NEXT_PUBLIC_RECONNECT_MAX_MS,
        ),
      );
    }
    function connect() {
      if (disposed) return;
      if (socket && socket.readyState <= WebSocket.OPEN) return;
      if (!navigator.onLine) {
        setConnection('offline');
        return;
      }
      if (!publicEnv.NEXT_PUBLIC_WS_URL) {
        setConnection('synchronization failure');
        setError('The WebSocket endpoint is not configured.');
        return;
      }
      const url = new URL(publicEnv.NEXT_PUBLIC_WS_URL);
      url.searchParams.set('matchId', id);
      url.searchParams.set('since', String(stateRef.current?.cursor ?? 0));
      const ws = new WebSocket(url);
      socket = ws;
      handshake = setTimeout(() => ws.close(), publicEnv.NEXT_PUBLIC_LIVE_TIMEOUT_MS);
      ws.onopen = () => {
        clearTimeout(handshake);
        void histories();
        void leaderboard();
        void metadata();
        void backfill()
          .then(() => {
            if (!disposed && socket === ws && ws.readyState === WebSocket.OPEN) {
              attempt = 0;
              setError('');
              setConnection('live');
            }
          })
          .catch(() => {
            if (!disposed) {
              setError(
                'Delivery synchronization failed; reconnecting from the last verified ball.',
              );
              ws.close();
            }
          });
      };
      ws.onmessage = (event) => {
        if (disposed || socket !== ws) return;
        try {
          const value: unknown = JSON.parse(String(event.data));
          const ball = ballEventSchema.safeParse(value);
          if (ball.success) {
            accept(ball.data);
            return;
          }
          const extra = supplementalEventSchema.parse(value),
            current = stateRef.current;
          if (!current) return;
          if (extra.type === 'chat') {
            if (extra.message.matchId !== id) throw new Error('Wrong match');
            commit({
              ...current,
              messages: mergeChat(current.messages, [extra.message], id, limit),
            });
          } else {
            if (extra.commentary.matchId !== id) throw new Error('Wrong match');
            commit({
              ...current,
              commentary: mergeCommentary(current.commentary, [extra.commentary], id, limit),
            });
          }
        } catch {
          setError(
            'An invalid or missing update was detected. Recovering from the last verified delivery.',
          );
          ws.close();
        }
      };
      ws.onclose = () => {
        if (socket === ws) reconnect();
      };
      ws.onerror = () => ws.close();
    }
    async function initialize() {
      try {
        const result = await get('/api/matches', matchesResponseSchema);
        const match = result.matches.find((m) => m.id === id);
        if (!match) throw new Error('Match unavailable');
        const history = await get(matchPath(id, 'balls?since=0'), ballsResponseSchema);
        if (disposed) return;
        if (
          history.balls.some((b, i) => b.matchId !== id || b.seq !== i + 1) ||
          (history.balls.at(-1)?.seq ?? 0) < match.lastSeq
        )
          throw new Error('Incomplete ball history');
        commit({
          match,
          cursor: match.lastSeq,
          balls: history.balls.filter((b) => b.seq <= match.lastSeq).slice(-limit),
          messages: [],
          commentary: [],
        });
        for (const ball of history.balls) if (ball.seq > match.lastSeq) accept(ball);
        connect();
      } catch (e) {
        if (!disposed) {
          setError(failureMessage(e));
          setConnection(navigator.onLine ? 'synchronization failure' : 'offline');
        }
      }
    }
    const online = () => {
      clearTimeout(timer);
      if (stateRef.current) connect();
      else void initialize();
    };
    const offline = () => {
      clearTimeout(timer);
      socket?.close();
      setConnection('offline');
    };
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    refreshRef.current = () => {
      void leaderboard();
      void metadata();
    };
    void initialize();
    return () => {
      disposed = true;
      abort.abort();
      clearTimeout(timer);
      clearTimeout(handshake);
      socket?.close();
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, [id]);
  return {
    state,
    connection,
    error,
    historyError,
    historyReady,
    board,
    boardError,
    addChat,
    refresh: () => refreshRef.current(),
  };
}
