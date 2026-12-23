# Krikbuzz Live: a live cricket match centre with AI.

KrikPulse is the product. Source of official wording and points is the participant-supplied PHASE-01B statement. All design choices, phase assignments and evidence plans are internal. The tables here and [test matrix](test-strategy.md) join by ID. [Contract keys](api-contract.md) identify exact endpoints and per-route tests. [Roadmap](implementation-roadmap.md) defines dependencies. No future feature has passed acceptance.

## Official scope

| ID  | Official requirement                                                                                                                                                                                                                                                          |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | Sign up and log in. Roles fan and admin enforced on the server.                                                                                                                                                                                                               |
| M2  | Every delivery stored with a sequence number. Scoreboard with runs, wickets, overs (legal balls only) and run rate, correct to the ball.                                                                                                                                      |
| M3  | WebSocket fan-out to every fan of a match within 1 second. A reconnecting client sends its last seq and gets every missed ball, in order, before live ones.                                                                                                                   |
| M4  | Before each over, fans predict the runs bucket for the next over. Locked when the over starts. One prediction per fan per over. Scored after the over: 10 for the right bucket. 3 for the next one. Live leaderboard.                                                         |
| M5  | Realtime chat per match. Rate limit: 5 messages per 10 seconds. AI moderation blocks abuse with HTTP 422.                                                                                                                                                                     |
| M6  | (a) One line of AI commentary for every ball, generated from the ball data only and never blocking the live feed. (b) Ask the match answers questions such as "who is the top scorer?" from stored data. Never invent a number. Refuse questions that the data cannot answer. |
| M7  | Responsive mobile UI. Loading, empty and error states. Keyboard and screen-reader basics.                                                                                                                                                                                     |
| G1  | Scale the WebSocket hub across 2 instances with Redis pub/sub.                                                                                                                                                                                                                |
| G2  | AI innings summary with 3 highlights when an innings ends.                                                                                                                                                                                                                    |
| B1  | Push notifications for wickets.                                                                                                                                                                                                                                               |
| B2  | PWA that works offline for the scorecard.                                                                                                                                                                                                                                     |
| B3  | Voice Ask the match.                                                                                                                                                                                                                                                          |
| SIM | A self-built ball simulator driving an always-live demo match with ID "demo", at least one ball every 3 seconds, looping forever.                                                                                                                                             |

B1-B3, SIM, H and SUB are internal identifiers. M1-M7, SIM, H and submission conditions are mandatory. G1/G2 are good to have. B1-B3 are optional bonuses. Phase numbers mean CODEX phases. All product rows also depend on 07 for UI and 09 for deployed verification.

## Engineering ownership and acceptance

| ID  | Phase and owner            | Contract and data dependencies                        | Acceptance evidence                                                                      | Risk or decision needed                                   | Current status                                 |
| --- | -------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------- |
| H   | 01 API/contracts           | H, process only                                       | Exact 200 JSON                                                                           | Liveness alone cannot prove readiness                     | Implemented locally                            |
| M1  | 02 API/database            | S L X, users and bearer identity                      | Automated auth/RBAC including X and human browser auth flows                             | Keyboard verification and deployment concerns remain      | Implemented and locally verified               |
| SIM | 03 worker/database         | M D X, teams, players, cycles, M1                     | Persisted cadence window, restart and concurrent producers                               | Hosted uptime and failure recovery                        | Implemented; local evidence in PHASE-03 report |
| M2  | 03 engine/worker/API       | M D W, SIM ordered balls                              | Automated engine/persistence checks and GIT-03 human scoring, transitions and restart    | Supported subset; match UI and W deferred                 | Locally verified (backend scope); UI deferred  |
| M3  | 04 API/web                 | W D, M2 cursor and durable rows                       | All 50 deployed clients meet deadline and recover exact ordered suffix                   | Buffer overflow, clock error                              | HTTP boundary only                             |
| M4  | 05 API/worker/database     | P R W, M1-M3 fan, over, settlement                    | One accepted pick before lock, one award, correct live totals                            | Meaning of next, incomplete overs, transitions and resets | Planned                                        |
| M5  | 06 API/ai                  | C W, M1 M3, approved chat and shared limiter          | Sixth blocked, abuse 422, only approved text reaches same match                          | Limit scope and provider failure                          | Planned                                        |
| M6  | 06 worker/API/ai           | Q W, M2 M3 delivery and batter facts                  | Every ball has one grounded AI line, independent live path, correct answers or refusal   | Model budget, injection, missing facts                    | Reserved AI only                               |
| M7  | 07 web                     | H S L M D W P R C Q X, M1-M6 states                   | Mobile score, feed, picks, ranking, chat and Ask usable with keyboard and assistive tech | Focus and announcement overload                           | Landing page only                              |
| G1  | 08 API                     | W D, M3 hubs and Redis                                | Two hubs see identical sequences after repair                                            | Pub/sub loss                                              | Local Redis configuration only                 |
| G2  | 06 worker/ai               | M6 final innings snapshot, proposed M detail          | Exactly three verified highlights once per finished innings                              | Sparse innings                                            | Planned                                        |
| B1  | 08 web/worker              | M2 wicket and consent, proposed subscription API      | One alert per wicket for subscribed devices                                              | Permission or unsupported browser                         | Planned                                        |
| B2  | 08 web                     | M D W, M7 last snapshot                               | Offline reload shows dated score and reconnect catches up                                | Stale cache                                               | Planned                                        |
| B3  | 08 web                     | Q, M6 speech transcript                               | Spoken request follows same grounding and refusal rules                                  | Consent, recognition errors                               | Planned                                        |
| SUB | 01B through 09 participant | H W and all deployed routes, Git and hosting evidence | [All submission conditions](submission-checklist.md) verified by human                   | Locked links, eligible dates, uptime                      | Open; PHASE-03 commit approval pending         |

### GIT-02 authentication evidence

The user confirmed registration, login/logout, incorrect-password and duplicate-email
rejection, invalid-email and minimum-password validation, Password Show/Hide,
client-navigation session persistence, refresh clearing the session, mobile
responsiveness and no unexpected console errors. Frontend/backend startup and
Windows shutdown were confirmed, including closed ports 3100/4100 and no remaining
app processes identified by the supplied inspection. These are human-reported
results, alongside the earlier automated authentication/RBAC evidence.

M1 is implemented and locally verified, not declared production-ready. Keyboard
accessibility, Linux shutdown verification, trusted proxy
configuration, Redis automatic recovery, session persistence improvements and bcrypt
capacity testing remain outstanding. M7 and other feature requirements are not
marked complete. See [the updated phase report](phase-02-report.md).

The user supplied successful hosted GitHub Actions results: foundation `b6b99c8`
in 58 seconds and authentication `f98a214` in 1 minute 27 seconds. These are
user-reported hosted results, not a PHASE-03 CI run. PHASE-03 is uncommitted;
hosted CI remains unverified and Git approval is pending. Admin route X now
has real PostgreSQL authorization/concurrency integration coverage. No M3/M4
or subsequent feature acceptance is implied.

### GIT-03 local acceptance evidence

M2 is locally verified for the PHASE-03 backend scope. The user confirmed frontend,
API, health and demo access; negative cursor 400 INVALID_CURSOR; unknown match
404 MATCH_NOT_FOUND; and valid incremental CMD requests. Earlier browser errors
were not reproduced; their cause remains unknown. Innings/cycle transitions and
Comets' preserved six-run victory were observed. Sequence was 289 before stopping,
then stable at 308 while the API remained available. Restart snapshot was 319;
since=308 returned contiguous 309–324 without duplicates. No-ball 311 was correctly
accounted and observed post-restart intervals were below three seconds. The user
confirmed stopping the frontend after it initially remained running.

A fresh read-only GIT-03 database audit found 351 contiguous deliveries, two cycles,
three innings whose states replayed exactly, the preserved six-run result and the
reported no-ball/suffix. Independent process inspection found no API/web/worker
processes or listeners on 3100/4100; idle test shells and their launcher remained.
This is not graceful shutdown evidence. Historical 126-test, typecheck, build and
cadence results were not rerun for documentation-only changes.

Match scoreboard UI and M3 onward remain unimplemented; no full competition or
production acceptance is implied. Keyboard accessibility, hosted PHASE-03 CI and
deployment concerns remain open. See [GIT-03 audit](phase-03-report.md#28-git-03-acceptance-and-precommit-audit).

## Official evaluation

| Category                    | Points | Evidence                                                                   |
| --------------------------- | -----: | -------------------------------------------------------------------------- |
| Auth and roles              |     10 | M1 secure authentication and server enforcement                            |
| Live feed and data model    |     12 | SIM M2 M3 persistence, correct score and replay                            |
| Realtime                    |     20 | M3 deployed 50 clients, every ball within one second and ordered reconnect |
| Predictions and leaderboard |     15 | M4 lock, scoring and duplicate prevention                                  |
| Fan chat                    |     10 | M5 realtime, limit and AI verdict                                          |
| AI features                 |     18 | M6 grounded commentary, answers and guardrails                             |
| Engineering                 |     15 | M7 UX, unit and contract tests, documentation and genuine commits          |

Base 100. Up to 30 additional points for working live bonus features. Maximum 130. No per-bonus allocation or separate G1/G2 points stated. No score claimed.

See [cricket decisions](cricket-rules.md), [AI controls](ai-architecture.md), [model](data-model.md), [replay](websocket-protocol.md) and [load protocol](performance-plan.md). Retain the existing TypeScript stack. The competition permits any stack.
