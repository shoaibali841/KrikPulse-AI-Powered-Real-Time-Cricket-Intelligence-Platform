# PHASE-07: Responsive live match centre

2026-12-27. Baseline main/ebade56, initially clean. The supplied brief reports
PHASE-01 through PHASE-06 committed/pushed and CI workflow #7 successful.
**GO for human REVIEW-07; browser and deployment acceptance remain pending.**

## Delivered scope

The home route `/` is now the forest-green/lime match centre. `/login` and `/signup`
retain their forms, password visibility controls and in-memory session model.
Guests can view matches, scores, recent deliveries, standings, chat and commentary;
fan-only interactions use existing bearer-protected APIs. Session expiry and 401
responses clear browser identity. No storage persistence or token-bearing WS URL.

MatchCentre provides match selection, account navigation, connection status,
loading/error/empty states and mobile section links. Scoreboard and DeliveryFeed
show persisted teams, simulated label, innings/cycle, batting side, score, legal
overs, run rate, target, latest result and delivery history. Extras and wickets
remain distinct. Required run rate and player scorecards are explicitly unavailable
because the API does not expose the quota/complete player statistics needed.

PredictionPanel selects only the next unstarted over inferred from authoritative
physical-delivery history, including wide/no-ball locking. Transition uncertainty
disables submission until the next innings is visible. Accepted responses are
shown for the current visit; 409 handles late/duplicate choices. No client points
or invented persistent prediction history. Leaderboard renders server rank, names,
points and exact/settled statistics, with the documented scoring explanation.

ChatPanel merges accepted messages by ID, renders plain text and never optimistically
publishes or automatically retries writes. It handles moderation 422, limit 429,
session 401 and provider 503. The scrollable history never forces scrolling.
AskPanel submits only on user action, displays answers/refusals/errors, and offers
question suggestions without fabricated answers. Commentary is attached by ball
sequence, filtered through current-cycle deliveries, and labels source=ai versus
source=fallback; missing commentary never blocks the scoreboard.

## Integration and consistency

New focused modules: components/match-centre.tsx, components/match-panels.tsx,
lib/use-match.ts, lib/use-action.ts, lib/match-state.ts and lib/api.ts.
Shared contracts validate REST and WS data. No backend source, route, schema,
migration, dependency or lockfile changes were needed.

useMatch reads the match snapshot and full initial persisted ball suffix, validates
sequence continuity, retains a bounded recent window, then connects with the
highest contiguous applied `since`. Replay duplicates are ignored. A gap/invalid
frame closes the connection and recovers from that cursor, without advancing over
the missing delivery. Capped exponential backoff with jitter and online/offline
handling distinguish connecting/live/reconnecting/offline/synchronization failure.
Unmount/match change aborts requests and clears sockets/timers. The last verified
score remains visible during automatic reconnect; explicit refresh reloads the view.

Chat/commentary history loads after socket open and merges with concurrent events;
commentary keeps the latest updatedAt and prefers AI on equal timestamps. Neither
supplemental type advances the ball cursor. Board reads are coalesced and guarded
by cycle/version, triggered on connection, cycle, over/innings completion and
successful predictions, not every ball. Metadata refreshes at transitions.

New public-only configuration, loaded from the existing development allowlist:
NEXT_PUBLIC_LIVE_TIMEOUT_MS=15000, NEXT_PUBLIC_RECONNECT_BASE_MS=500,
NEXT_PUBLIC_RECONNECT_MAX_MS=15000, NEXT_PUBLIC_HISTORY_LIMIT=100. Existing public
API/WS endpoints and auth timeout remain. Production requires configured HTTPS/WSS
endpoints at build time; missing configuration displays an honest unavailable state.
No server secret is imported into frontend configuration.

## Executed verification

- New focused frontend suite: 22/22 passed (744 ms), using isolated fixtures and
  controlled fetch responses. Covers contiguous replay/deduplication, gaps, bounds,
  cycle changes, illegal-ball locking, chat identity, commentary updates, bounded
  retry delay, HTTP errors including 401, cancellation and secure configuration.
- Full regression: 189 passed, one configuration assertion failed out of 190
  (11 files, 34.53 seconds). That assertion expected the old exact defaults object.
  Updated it to include the four new public settings; affected suite then passed
  16/16 (526 ms). Successful unchanged backend suites were not rerun. All 190
  distinct cases have passing evidence across these runs.
- Lint passed. Workspace typecheck: 15/15 tasks. Workspace build: 9/9 tasks.
  A final frontend-only production build also passed after extending the development
  public-env allowlist. No dependencies installed and no transport load rerun.
- Read-only HTTP smoke: frontend `/`, `/login`, `/signup`, isolated API health and
  match list all returned 200; the home HTML contained the match-centre shell.
  API child exited 0 and the created web process was stopped. No worker was run
  for this check, no AI request was made, and saved DATABASE_URL was preserved.
- Browser skill setup failed (`setResponseMeta` unavailable; recovery found no
  initialized browser agent). No DOM interaction or screenshot was possible.
  HTTP smoke does not establish client hydration or browser journey correctness.

Responsive CSS supports one-column mobile and two-column desktop, wrapping headers,
44px controls, bounded scroll areas, semantic forms/landmarks/headings, skip link,
visible focus, radio fieldsets, error/status regions and reduced motion. Score and
chat streams are not aggressive live regions. Viewports 360/390/768/1440, actual
keyboard navigation, screen-reader behavior and visual contrast require human
verification; no completed accessibility audit is claimed.

## Isolated human verification (Windows CMD)

Use separate CMD windows from D:\KrikPulse. Docker PostgreSQL and Redis must be
running; the existing krikpulse_test_auth database is reused. No reset/provisioning
is required. Build artifacts were verified in this session. Keep credentials private.

API, with process-only test database and origin overrides:

```bat
cd /d D:\KrikPulse
node --env-file=.env --input-type=module -e "import {spawn} from 'node:child_process'; import {parseTestDatabaseEnv} from './packages/config/dist/index.js'; const db=parseTestDatabaseEnv({...process.env,NODE_ENV:'test'}); spawn(process.execPath,['dist/server.js'],{cwd:'apps/api',stdio:'inherit',env:{...process.env,NODE_ENV:'test',DATABASE_URL:db.DATABASE_URL,API_PORT:'4100',WEB_ORIGIN:'http://localhost:3100'}});"
```

Frontend development server (these values affect this CMD window only):

```bat
cd /d D:\KrikPulse
set "NEXT_PUBLIC_API_URL=http://localhost:4100"
set "NEXT_PUBLIC_WS_URL=ws://localhost:4100/ws"
pnpm --filter @krikpulse/web dev --port 3100
```

Worker for live cricket and labelled fallback, with new AI calls disabled to preserve
quota. Existing saved AI commentary remains retrievable. Remove the empty-key override
only when intentionally verifying real worker AI with sufficient provider quota.

```bat
cd /d D:\KrikPulse
node --env-file=.env --input-type=module -e "import {spawn} from 'node:child_process'; import {parseTestDatabaseEnv} from './packages/config/dist/index.js'; const db=parseTestDatabaseEnv({...process.env,NODE_ENV:'test'}); spawn(process.execPath,['dist/index.js'],{cwd:'apps/worker',stdio:'inherit',env:{...process.env,NODE_ENV:'test',DATABASE_URL:db.DATABASE_URL,GEMINI_API_KEY:''}});"
```

Open http://localhost:3100. API: http://localhost:4100/api/health.
Socket: ws://localhost:4100/ws?matchId=demo&since=0.

1. At 360, 390, 768 and 1440px, check no horizontal overflow, score priority and all
   four section links. Tab through controls; inspect focus, labels and screen-reader
   navigation. Enable reduced motion and inspect loading/error states.
2. As guest, inspect live scores, extras, wickets, history, innings/cycle transitions
   and standings; writes require login. Log in with an isolated fan; test predictions
   and duplicate/late rejection, then logout/re-login and refresh clearing the session.
3. Disconnect/reconnect network or stop/restart only the API: last score stays marked
   stale, replay has no duplicates/gaps, and chat/commentary history merges correctly.
4. Submit a safe chat deliberately; check pending/accepted states and two-tab delivery.
   Test moderation rejection, rate-limit, expired-token and provider-error states.
   A lost chat response must not auto-resubmit. Reading older chat must not force scroll.
5. Ask a supported and unsupported question deliberately; compare with persisted
   facts. Inspect fallback versus AI labels and later replacement on the correct ball.
   Sustainable continuous AI remains blocked by the known provider quota limitation.

Stop each process with Ctrl+C, then inspect from CMD:

```bat
powershell -NoProfile -Command "Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in 3100,4100 } | Select-Object LocalPort,OwningProcess"
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match 'KrikPulse|dist[/\\](server|index)\.js|next.*(dev|start)' } | Select-Object ProcessId,Name"
set "NEXT_PUBLIC_API_URL="
set "NEXT_PUBLIC_WS_URL="
```

Closing these CMD windows also removes temporary overrides. Normal DATABASE_URL
was never edited. Do not delete Docker volumes or reset databases.

## Limitations and decision

GO for human REVIEW-07, not deployment acceptance. Existing REVIEW-06 human evidence
verified real chat/Q&A and some AI commentary, but free-tier quota cannot sustain
continuous per-ball AI. This phase does not fix quota/backlog or claim full M6.
G2, PWA, push and voice remain unimplemented. PHASE-08 has not started.

Initial full-history REST responses remain unbounded on the wire; retained browser
arrays are bounded. Supplemental reconnect history is bounded by the server and
cannot guarantee every historical chat message. Prediction UI conservatively waits
for observed innings transitions; the server handles submission races. No personal
prediction history endpoint exists. Connection status describes transport, not a
worker health guarantee. Browser hydration/journeys and deployment HTTPS/WSS,
CORS/proxy, hosted CI and Linux signal checks remain review/deployment work.

## Final hygiene and staging inventory

The 137-file redacted scan found only unchanged local database placeholders in
.env.example; no exposed provider keys/tokens, generated artifacts, large binaries
or broken internal links/anchors. Repository formatting and git diff --check passed.
The final delivery-list keyboard focus addition passed frontend typecheck. Database/Redis remained
healthy. Final inspection found no app processes or listeners on 3100/4100; two
matching Node processes were identified as tooling and preserved. Free C/D/E:
6.77 / 43.69 / 79.87 GiB. No saved secrets or normal database configuration changed.

Inventory: 14 modified tracked files, 8 new files; no deletions/renames.
Only after human review, use the explicit Windows CMD staging list below:

```bat
cd /d D:\KrikPulse
git add -- ".env.example"
git add -- "ARCHITECTURE.md"
git add -- "README.md"
git add -- "apps/web/next.config.ts"
git add -- "apps/web/src/app/globals.css"
git add -- "apps/web/src/app/layout.tsx"
git add -- "apps/web/src/app/page.tsx"
git add -- "apps/web/src/components/auth-form.tsx"
git add -- "apps/web/src/components/auth-provider.tsx"
git add -- "apps/web/src/components/match-centre.tsx"
git add -- "apps/web/src/components/match-panels.tsx"
git add -- "apps/web/src/lib/api.ts"
git add -- "apps/web/src/lib/env.ts"
git add -- "apps/web/src/lib/match-state.ts"
git add -- "apps/web/src/lib/use-action.ts"
git add -- "apps/web/src/lib/use-match.ts"
git add -- "docs/ai-usage-log.md"
git add -- "docs/implementation-roadmap.md"
git add -- "docs/phase-07-report.md"
git add -- "docs/requirements.md"
git add -- "tests/contract/config.test.ts"
git add -- "tests/contract/frontend.test.ts"
git diff --cached --check
git diff --cached --stat
```

Recommended commit message:
`feat(web): build responsive live match centre with realtime fan interactions`

No staging, commit or push was performed. Awaiting human REVIEW-07.

## Human REVIEW-07 evidence

Human verification performed on 2026-12-27 using Chrome and the isolated local test environment.

- PASS: Desktop and responsive mobile layouts at 485 × 634 and 390 × 844 viewports.
- PASS: Public match viewing and authenticated fan participation.
- PASS: Live scoreboard, delivery feed, wicket indicators, innings transitions and match-cycle rollover.
- PASS: Prediction submission and accepted prediction feedback.
- PASS: Leaderboard settlement displaying three points for an adjacent prediction bucket.
- PASS: Accepted cricket-related chat messages displayed in the chat history.
- PASS: Explicit abusive message rejection with visible moderation feedback.
- PASS: Grounded Ask AI response for the current run rate.
- PASS: Unsupported stadium attendance question correctly refused.
- PASS: Offline detection and preservation of the last known score.
- PASS: Connection recovery using `balls?since=940`, HTTP 200, and sequence advancement from 940 to 956.
- PASS: Authenticated session retained during connection recovery.
- PARTIAL PASS: Visible keyboard focus, Tab navigation and arrow-key prediction bucket selection verified. Complete keyboard traversal and screen-reader verification remain outstanding.

### Known limitations

- Historical commentary backlog delays commentary for current deliveries.
- Sustainable AI commentary coverage remains constrained by provider quotas and availability.
- Intermittent moderation service failures were observed and handled with visible error feedback.
- Required run rate and player scorecards are unavailable through the current API.
- Complete accessibility verification remains outstanding.
- Individual replay ordering and duplicate prevention were not independently verified during the browser recovery test.

Decision: GO for PHASE-07 finalization with documented limitations. Production deployment and public URL verification remain pending under PHASE-08.
