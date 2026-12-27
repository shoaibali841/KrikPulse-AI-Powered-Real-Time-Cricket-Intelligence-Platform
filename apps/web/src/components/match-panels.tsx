'use client';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import {
  CRICKET,
  PREDICTION,
  SOCIAL,
  predictionResponseSchema,
  chatMessageSchema,
  leaderboardResponseSchema,
} from '@krikpulse/contracts';
import { type MatchState, type Chat, eligibleOver, ballLabel } from '../lib/match-state';
import { matchPath } from '../lib/api';
import { useAction } from '../lib/use-action';
import { useAuth } from './auth-provider';

export function Scoreboard({ state, stale }: { state: MatchState; stale: boolean }) {
  const { match, balls } = state,
    score = match.score;
  const batting = match.teams.find((t) => t.id === match.battingTeamId);
  const recent = balls
    .filter((b) => b.cycleId === match.cycleId && b.innings === match.innings)
    .slice(-CRICKET.ballsPerOver);
  const result = match.lastResult;
  return (
    <section className="scoreboard" aria-labelledby="score-title">
      <div className="score-heading">
        <span className="eyebrow">SIMULATED MATCH</span>
        <span className="tag">
          {match.status === 'waiting'
            ? 'Awaiting first ball'
            : `Cycle ${match.cycleNumber} · Innings ${match.innings}`}
        </span>
      </div>
      <h1 id="score-title">
        {match.teams[0]?.name} <span className="versus">vs</span> {match.teams[1]?.name}
      </h1>
      <p className="muted">
        {batting ? `${batting.name} batting` : 'Batting side awaiting synchronized match details'}
      </p>
      <div className="score-line">
        <strong>{score ? `${score.runs}/${score.wickets}` : '—'}</strong>
        <span>
          {score ? `${score.overs} overs` : 'No deliveries yet'}
          <small>{stale ? 'Last known score · reconnecting' : 'Synchronized score'}</small>
        </span>
      </div>
      <dl className="score-metrics">
        <div>
          <dt>Run rate</dt>
          <dd>{score?.runRate?.toFixed(2) ?? '—'}</dd>
        </div>
        <div>
          <dt>Target</dt>
          <dd>{match.target ?? '—'}</dd>
        </div>
        <div>
          <dt>Sequence</dt>
          <dd>{state.cursor}</dd>
        </div>
      </dl>
      <div className="recent-row">
        <span className="muted">Recent deliveries</span>
        <div className="ball-chips">
          {recent.map((ball) => (
            <span
              className={`ball-chip ${ball.wicket ? 'wicket' : ball.batRuns >= 4 ? 'boundary' : ''}`}
              key={ball.seq}
              title={`Delivery ${ball.seq}: ${ball.runs} runs${ball.legal ? '' : ', illegal delivery'}`}
            >
              {ballLabel(ball)}
            </span>
          ))}
          {!recent.length && <span className="muted">Waiting for play</span>}
        </div>
      </div>
      {result && (
        <p className="result">
          Latest completed result:{' '}
          {result.kind === 'tie'
            ? 'Match tied'
            : `${match.teams.find((t) => t.id === result.winnerTeamId)?.name ?? 'Winning team'} won by ${result.margin} ${result.by}`}
        </p>
      )}
      <p className="micro">
        Overs count legal balls only. Required rate is unavailable: the API does not expose the
        innings quota.
      </p>
    </section>
  );
}
export function DeliveryFeed({ state }: { state: MatchState }) {
  const balls = state.balls
    .filter((b) => b.cycleId === state.match.cycleId)
    .slice()
    .reverse();
  return (
    <section id="feed" className="panel feed-panel">
      <div className="panel-heading">
        <h2>Ball by ball</h2>
        <span className="tag">CURRENT CYCLE</span>
      </div>
      <p className="muted">Persisted deliveries, newest first. Commentary arrives separately.</p>
      {!balls.length ? (
        <p className="empty">The first delivery will appear here.</p>
      ) : (
        <ol className="delivery-list" tabIndex={0} aria-label="Recent deliveries">
          {balls.map((ball) => {
            const commentary = state.commentary.find((c) => c.ballSeq === ball.seq);
            return (
              <li key={ball.seq}>
                <div className="delivery-marker">
                  <strong>
                    {ball.over - 1}.{ball.ballInOver}
                  </strong>
                  <span>#{ball.seq}</span>
                </div>
                <div className="delivery-copy">
                  <div className="row">
                    <h3>
                      {ball.wicket ? 'Wicket' : `${ball.runs} ${ball.runs === 1 ? 'run' : 'runs'}`}
                      {!ball.legal ? ' · Extra delivery' : ''}
                    </h3>
                    <span className={`ball-chip ${ball.wicket ? 'wicket' : ''}`}>
                      {ballLabel(ball)}
                    </span>
                  </div>
                  <p className="muted">
                    Innings {ball.innings} · {ball.scoreAfter.runs}/{ball.scoreAfter.wickets} ·{' '}
                    {ball.scoreAfter.overs} overs
                    {ball.inningsComplete
                      ? ' · Innings complete'
                      : ball.overComplete
                        ? ' · Over complete'
                        : ''}
                  </p>
                  <div className="commentary">
                    <span className="micro">
                      {commentary
                        ? commentary.source === 'ai'
                          ? 'AI commentary · grounded selection'
                          : 'Automated factual fallback'
                        : 'Commentary not yet available'}
                    </span>
                    {commentary && <p>{commentary.text}</p>}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <p className="micro">
        Recent history is bounded. Player scorecards are not supplied by this API.
      </p>
    </section>
  );
}
function FanGate() {
  const { session } = useAuth();
  return (
    <p className="form-help">
      {session ? (
        'Fan accounts can participate; this account is an admin.'
      ) : (
        <>
          <Link href="/login">Log in</Link> or <Link href="/signup">sign up</Link> to join in.
          Public viewing stays open.
        </>
      )}
    </p>
  );
}
export function PredictionPanel({
  state,
  live,
  refresh,
}: {
  state: MatchState;
  live: boolean;
  refresh: () => void;
}) {
  const { session } = useAuth(),
    action = useAction();
  const [accepted, setAccepted] = useState<
    z.infer<typeof predictionResponseSchema>['prediction'] | null
  >(null);
  const [bucket, setBucket] = useState<string>(PREDICTION.buckets[0]);
  const target = eligibleOver(state),
    fan = session?.user.role === 'fan';
  const same =
    accepted &&
    accepted.cycleId === state.match.cycleId &&
    accepted.innings === target?.innings &&
    accepted.over === target?.over;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!target || !live) return;
    const response = await action.run(
      matchPath(state.match.id, 'predictions'),
      predictionResponseSchema,
      { ...target, bucket },
    );
    if (response) {
      setAccepted(response.prediction);
      refresh();
    }
  }
  return (
    <section id="predictions" className="panel">
      <div className="panel-heading">
        <h2>Call the next over</h2>
        <span className="tag">PREDICT</span>
      </div>
      <p className="muted">
        {target
          ? `Innings ${target.innings} · Over ${target.over}`
          : 'Waiting for the next innings to open.'}
      </p>
      <form onSubmit={submit}>
        <fieldset disabled={!fan || !live || !target || Boolean(same) || action.pending}>
          <legend>How many team runs, including extras?</legend>
          <div className="bucket-options">
            {PREDICTION.buckets.map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name="bucket"
                  value={value}
                  checked={bucket === value}
                  onChange={() => setBucket(value)}
                />
                <span>{value}</span>
              </label>
            ))}
          </div>
          <button className="primary" type="submit">
            {action.pending ? 'Submitting…' : same ? 'Prediction accepted' : 'Lock my prediction'}
          </button>
        </fieldset>
      </form>
      {!fan && <FanGate />}
      {!live && <p className="form-help">Reconnect before making a prediction.</p>}
      {accepted && (
        <p role="status">
          Accepted: innings {accepted.innings}, over {accepted.over}, {accepted.bucket} runs
          {accepted.cycleId !== state.match.cycleId ? ' (previous cycle)' : ''}.
        </p>
      )}
      {action.error && (
        <p className="form-error" role="alert">
          {action.error}
        </p>
      )}
      <p className="micro">
        Exact bucket: {PREDICTION.exact} points. Either adjacent bucket: {PREDICTION.adjacent}.
        Otherwise {PREDICTION.incorrect}. Partial final overs are void. The first physical delivery
        locks its over, including wides and no-balls. Server decisions are final.
      </p>
      <p className="micro">
        Accepted choices shown for this visit only; personal history is not available.
      </p>
    </section>
  );
}
export function Leaderboard({
  board,
  error,
}: {
  board: z.infer<typeof leaderboardResponseSchema> | null;
  error: string;
}) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Fan standings</h2>
        <span className="tag">THIS CYCLE</span>
      </div>
      {error && (
        <p role="status" className="form-error">
          {error} Standings may be stale.
        </p>
      )}
      {!board ? (
        <p className="empty">Loading standings…</p>
      ) : !board.entries.length ? (
        <p className="empty">No settled predictions yet. Make your call for the next over.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">Current cycle leaderboard, points descending</caption>
            <thead>
              <tr>
                <th scope="col">Rank / fan</th>
                <th scope="col">Points</th>
                <th scope="col">Exact / settled</th>
              </tr>
            </thead>
            <tbody>
              {board.entries.map((row) => (
                <tr key={row.userId}>
                  <th scope="row">
                    <span className="rank">{row.rank}</span>
                    {row.name}
                  </th>
                  <td className="points">{row.points}</td>
                  <td>
                    {row.correct} / {row.predictions}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="micro">
        Points are awarded by the server after completed overs. Ties use fan ID order.
      </p>
    </section>
  );
}
export function ChatPanel({
  state,
  addChat,
  historyError,
  historyReady,
}: {
  state: MatchState;
  addChat: (message: Chat) => void;
  historyError: string;
  historyReady: boolean;
}) {
  const { session } = useAuth(),
    action = useAction();
  const [text, setText] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    const result = await action.run(
      matchPath(state.match.id, 'chat'),
      z.strictObject({ message: chatMessageSchema }),
      { text },
    );
    if (result) {
      addChat(result.message);
      setText('');
    }
  }
  return (
    <section id="chat" className="panel">
      <div className="panel-heading">
        <h2>From the stands</h2>
        <span className="tag">FAN CHAT</span>
      </div>
      {historyError && (
        <p className="form-error" role="status">
          {historyError}
        </p>
      )}
      <div
        className="chat-history"
        tabIndex={0}
        role="region"
        aria-label="Recent accepted chat messages"
      >
        {!historyReady && !state.messages.length ? (
          <p className="empty" role="status">
            Loading recent messages…
          </p>
        ) : !state.messages.length ? (
          <p className="empty">No accepted messages loaded yet. Start the conversation.</p>
        ) : (
          <ol>
            {state.messages.map((m) => (
              <li key={m.id}>
                <div className="row">
                  <strong>{m.name}</strong>
                  <time dateTime={m.createdAt}>
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                </div>
                <p>{m.text}</p>
              </li>
            ))}
          </ol>
        )}
      </div>
      <form onSubmit={submit}>
        <label htmlFor="chat-text">Your message</label>
        <textarea
          id="chat-text"
          maxLength={SOCIAL.textLength}
          required
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={session?.user.role !== 'fan' || action.pending}
          placeholder="Keep it about cricket. Keep it respectful."
        />
        <button
          className="primary"
          disabled={session?.user.role !== 'fan' || action.pending || !text.trim()}
        >
          {action.pending ? 'Checking message…' : 'Send message'}
        </button>
      </form>
      {session?.user.role !== 'fan' && <FanGate />}
      {action.error && (
        <p className="form-error" role="alert">
          {action.error} A lost response may still have saved your message; check history before
          resending.
        </p>
      )}
      <p className="micro">
        AI moderated · 5 attempts per 10 seconds. Only accepted messages appear. New messages never
        force your scroll position.
      </p>
    </section>
  );
}
export function AskPanel({ matchId }: { matchId: string }) {
  const { session } = useAuth(),
    action = useAction();
  const [question, setQuestion] = useState(''),
    [answer, setAnswer] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setAnswer('');
    const result = await action.run(
      matchPath(matchId, 'ask'),
      z.strictObject({ answer: z.string().max(1000) }),
      { question },
    );
    if (result) setAnswer(result.answer);
  }
  return (
    <section id="ask" className="panel">
      <div className="panel-heading">
        <h2>Ask the match</h2>
        <span className="tag">GROUNDED AI</span>
      </div>
      <p className="muted">Answers from stored match facts. No guesses.</p>
      <div className="suggestions">
        {[
          'What is the current run rate?',
          'Who is the top scorer?',
          'What is the chase target?',
        ].map((q) => (
          <button type="button" key={q} onClick={() => setQuestion(q)} disabled={action.pending}>
            {q}
          </button>
        ))}
      </div>
      <form onSubmit={submit}>
        <label htmlFor="question">Your question</label>
        <textarea
          id="question"
          maxLength={SOCIAL.questionLength}
          required
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={session?.user.role !== 'fan' || action.pending}
        />
        <button
          className="primary"
          disabled={session?.user.role !== 'fan' || action.pending || !question.trim()}
        >
          {action.pending ? 'Consulting match facts…' : 'Ask AI'}
        </button>
      </form>
      {session?.user.role !== 'fan' && <FanGate />}
      {action.error && (
        <p className="form-error" role="alert">
          {action.error}
        </p>
      )}
      {answer && (
        <div className="answer" role="status">
          <h3>Match answer</h3>
          <p>{answer}</p>
        </div>
      )}
      <p className="micro">
        AI selects verified facts. Unsupported information is unavailable. Provider quota can
        temporarily limit answers.
      </p>
    </section>
  );
}
