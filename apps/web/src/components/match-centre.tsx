'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CRICKET, matchesResponseSchema, type MatchView } from '@krikpulse/contracts';
import { api, failureMessage } from '../lib/api';
import { useMatch } from '../lib/use-match';
import { useAuth, AuthNavigation } from './auth-provider';
import {
  Scoreboard,
  DeliveryFeed,
  PredictionPanel,
  Leaderboard,
  ChatPanel,
  AskPanel,
} from './match-panels';

function Loading() {
  return (
    <div className="loading-panel" role="status">
      <span>Loading the match centre…</span>
      <div className="skeleton score-skeleton" />
      <div className="skeleton" />
      <div className="skeleton" />
    </div>
  );
}
function LiveMatch({ id, retry }: { id: string; retry: () => void }) {
  const live = useMatch(id),
    { session } = useAuth();
  return (
    <>
      <div className="connection-row">
        <span
          className={`connection ${live.connection === 'live' ? 'connected' : ''}`}
          role="status"
        >
          <i aria-hidden="true" />
          {live.connection}
        </span>
        <button onClick={retry} className="quiet">
          Reconnect / refresh
        </button>
      </div>
      {live.error && (
        <p className="notice" role="status">
          {live.error}
        </p>
      )}
      {live.state ? (
        <>
          <Scoreboard state={live.state} stale={live.connection !== 'live'} />
          <nav className="section-nav" aria-label="Match sections">
            <a href="#feed">Live feed</a>
            <a href="#predictions">Predictions</a>
            <a href="#chat">Chat</a>
            <a href="#ask">Ask AI</a>
          </nav>
          <div className="dashboard">
            <DeliveryFeed state={live.state} />
            <div className="support-panels" key={session?.user.id ?? 'guest'}>
              <PredictionPanel
                state={live.state}
                live={live.connection === 'live'}
                refresh={live.refresh}
              />
              <Leaderboard
                board={live.board?.cycleId === live.state.match.cycleId ? live.board : null}
                error={live.boardError}
              />
              <ChatPanel
                state={live.state}
                addChat={live.addChat}
                historyError={live.historyError}
                historyReady={live.historyReady}
              />
              <AskPanel matchId={id} />
            </div>
          </div>
        </>
      ) : live.error ? (
        <div className="panel empty">
          Match data is unavailable. Reconnect when the API is reachable.
        </div>
      ) : (
        <Loading />
      )}
    </>
  );
}
export function MatchCentre() {
  const [matches, setMatches] = useState<MatchView[] | null>(null),
    [selected, setSelected] = useState(''),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void api('/api/matches', matchesResponseSchema, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) {
          setMatches(result.matches);
          setSelected((old) =>
            result.matches.some((m) => m.id === old)
              ? old
              : (result.matches.find((m) => m.id === CRICKET.demoId)?.id ??
                result.matches[0]?.id ??
                ''),
          );
          setError('');
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(failureMessage(e));
      });
    return () => controller.abort();
  }, [revision]);
  const retry = () => setRevision((value) => value + 1);
  return (
    <div className="shell">
      <header className="app-header">
        <Link className="brand" href="/" aria-label="KrikPulse match centre">
          <span className="brand-mark" aria-hidden="true">
            K
          </span>
          KrikPulse<span className="brand-dot">.</span>
        </Link>
        <AuthNavigation />
      </header>
      <main id="main">
        <div className="centre-heading">
          <div>
            <p className="eyebrow">THE MATCH CENTRE</p>
            <p className="tagline">Every Ball. Every Fan. In Sync.</p>
          </div>
          {matches && matches.length > 1 && (
            <label className="match-picker">
              Match
              <select value={selected} onChange={(e) => setSelected(e.target.value)}>
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.teams.map((t) => t.name).join(' vs ')}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {error ? (
          <div className="panel">
            <p className="form-error" role="alert">
              {error}
            </p>
            <button onClick={retry}>Try again</button>
          </div>
        ) : !matches ? (
          <Loading />
        ) : !matches.length ? (
          <section className="panel empty">
            <h1>No matches available</h1>
            <p>Matches will appear here when the server has provisioned them.</p>
            <button onClick={retry}>Refresh matches</button>
          </section>
        ) : (
          <LiveMatch key={`${selected}:${revision}`} id={selected} retry={retry} />
        )}
      </main>
      <footer>
        <strong>KrikPulse</strong>
        <span>Simulated cricket. Real fan participation.</span>
        <span>Krikbuzz Live · India AI Open 2026</span>
      </footer>
    </div>
  );
}
