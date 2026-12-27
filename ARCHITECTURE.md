# KrikPulse architecture

## Implemented foundation

Three applications share strict ESM TypeScript packages in a pnpm/Turbo workspace.
Next serves the responsive match centre and signup/login forms with in-memory sessions.
Express exposes process liveness, PostgreSQL-backed bearer authentication and match REST APIs.
A separate Node HTTP server owns startup/shutdown and the native WebSocket upgrade
boundary. The worker advances persistent demo cricket with signal handlers. PostgreSQL and Redis are
local Compose services; the API uses PostgreSQL for users and Redis for auth limits.

```mermaid
flowchart LR
  Fan[Fan browser] --> Web[Next.js match centre and auth pages]
  Client[HTTP client] --> API[Express health, auth and match API]
  Web -->|Authentication REST| API
  API -->|Users, roles, match reads and admin advancement| DB[(PostgreSQL)]
  API -->|Authentication limits| Redis[(Redis)]
  Worker[Cricket simulator] -->|Locked atomic delivery| DB
  Client -->|Native WebSocket| API
  API -->|Committed Ball claims and ordered replay| DB
  API <-->|Publication hints| Redis
  Worker -->|Leased ball commentary| DB
  Worker -->|Verified delivery facts| AI[Gemini provider]
  API -->|Moderation and grounded questions| AI
```

Solid arrows describe implemented request paths. Dotted arrows are proposals.

## Responsibilities and boundaries

PHASE-03 adds a pure engine and a database service shared by API and worker.
`advanceMatch` holds a PostgreSQL match-row lock through due-time checking,
sequence allocation, delivery/state persistence and innings/cycle completion.
It returns only committed events. Reads use consistent snapshots. The worker
awaits each tick, retries with capped backoff, and resumes the durable head after
restart. See [ADR-006](docs/decisions/ADR-006.md) for transaction and schema details.
The explicit demo seed contains fictional identities only. PHASE-03 did not add
WebSocket publication; PHASE-04 now implements it via Ball metadata and Redis.
There is no runtime seed. PHASE-05 adds predictions and settlement; PHASE-06 adds grounded AI.

| Unit           | Responsibility                                                                           |
| -------------- | ---------------------------------------------------------------------------------------- |
| web            | Presentation, accessible interaction, future connection/replay state; no server secrets  |
| api            | HTTP lifecycle, authentication/authorization, native WebSockets and reliable publication |
| worker         | Persistent simulator scheduling and separately leased commentary work                    |
| cricket-engine | Pure deterministic scoring/rules; no I/O or AI                                           |
| contracts      | Shared health, authentication, cricket state and delivery schemas                        |
| database       | User/cricket schema, migrations, client lifecycle and locked PostgreSQL advancement      |
| ai             | Server-only Gemini adapter with verified fact selection and bounded requests             |
| config         | Validated consumed runtime settings; no global import-time server initialization         |
| logger         | Structured metadata logging; callers must exclude user payloads and secrets              |

Create `modules`, `middleware`, `websocket`, `features`, `hooks`, `stores`,
worker `simulator/commentary/summary/jobs`, and e2e/load fixtures only as behavior
is implemented. Empty directory trees and mock working features are intentionally absent.

## Data model

The User model is migrated for M1. [Authentication architecture](docs/authentication.md)
documents fields, constraints, password/token policy, rate limits and provisioning.
Team, Player, Match, MatchCycle, Innings, Over and Ball are implemented for M2/SIM.
Predictions persist choices and awards. ChatMessage, Commentary and MatchUpdate
support moderated chat and asynchronous AI updates. Ball columns hold durable
publication and commentary work; MatchUpdate holds ordered supplemental events.

See the [proposed ER diagram and constraints](docs/data-model.md). A stable match owns multiple cycles. Each cycle has innings and overs. A delivery belongs to an over and is uniquely identified by match and seq. Preserve seq across cycles. Refer to [scoring and simulator rules](docs/cricket-rules.md).

## Implemented real-time strategy

A worker claiming a due tick under a match-row lock uses a database transaction to allocate a
persistent sequence and update cricket state. Do not rely on wall clocks,
in-memory counters or PostgreSQL sequence allocation alone for commit ordering.
A match-row lock serializes sequence allocation with commit. Ball column defaults
persist publication intent in that same transaction. Redis pub/sub hints API
instances; PostgreSQL remains the durable truth.

The demo must produce at least one delivery every three seconds. Every ball must reach all 50 deployed clients within one second. Measure every pair using the [performance protocol](docs/performance-plan.md).
Use bounded socket buffers, disconnect slow clients safely, and apply origin checks
and validate public read subscriptions at upgrade. Redis loss must not lose durable events.

## Reconnect replay

PHASE-04 implements the equivalent shared durable catch-up path described in
[ADR-007](docs/decisions/ADR-007.md): one ordered writer for replay and live,
bounded shared match pages, scalar Redis hints and periodic reconciliation.
The original subscribe/buffer strategy below explains the race this avoids;
there is no separate unbounded per-socket live buffer in the implementation.

Client sends the last applied `since` sequence. Server subscribes/buffers live events,
captures a durable high-water mark, replays `since < seq <= highWater` in ascending
order, then drains buffered events with higher sequence. Clients deduplicate and
detect gaps. Backfill from durable storage, bound replay pages/buffers, and restart
the handshake on overflow. Reconcile periodically so a dropped pub/sub event does
not strand a connected client. Confirm retention, resets and error frames before implementation.

## Implemented AI grounding (PHASE-06)

Deterministic code owns scoring and prediction settlement. A separate worker loop
claims committed Ball work with expiring, fenced leases. Gemini selects verified
fact IDs; server code renders the corresponding sentences, including every number.
Questions use a consistent match/cycle snapshot; unsupported questions return an
explicit unavailable answer. No tools or generated SQL are permitted. Moderation
uses a strict boolean verdict and fails closed. Shared Redis limits chat to five
attempts per ten seconds per fan across matches and API instances. Commentary
fallbacks remain labelled and retryable; they do not count as AI coverage.
See [AI boundaries and limitations](docs/ai-architecture.md). Real Gemini verification
is pending; automated tests use controlled provider doubles only.

## Security and reliability

Request IDs are generated server-side. Helmet headers, exact-origin CORS, 16 KiB
JSON limits and generic error responses are implemented. CORS is a browser policy,
not authentication. Shutdown stops acceptance, drains HTTP connections and enforces
a deadline. Worker timers are cleared on signals. Windows console lifecycle and
POSIX deployment signal delivery differ; test each deployment environment.

Before public deployment: review authentication and proxy-aware abuse controls,
implement WebSocket authentication, assess the bearer-token threat model,
TLS termination, secret management, readiness checks, dependency maintenance,
backups, resource limits and observability. Current Redis has no password because
it is local-only and must not be exposed to untrusted hosts or networks.
Compose publishes databases on 127.0.0.1 only.

## Trade-offs and scaling

One repo simplifies atomic contract changes and dependency alignment; compiled
package exports keep server runtime resolution explicit. Native ws provides the
requested protocol with less abstraction but requires custom replay/backpressure.
PostgreSQL transactions simplify durable ordering; Redis reduces multi-instance
fan-out coupling but is not a replay log. Async AI improves delivery latency but
requires eventual UI updates and retry-safe jobs. The database package migrates only
users, cricket, predictions and PHASE-06 chat/commentary models; later migrations follow their feature phases.

See ADR-001 through [ADR-007](docs/decisions/ADR-007.md). PHASE-04 implements durable
Ball publication, Redis distribution and shared ordered catch-up. See the measured
[phase report](docs/phase-04-report.md). Other future strategies remain proposals; no unmeasured throughput,
security certification or production-readiness claim is made.

## Proposed deployment and reconnect

Terminate HTTPS/WSS at an upgrade-capable proxy. Route public read streams and bearer-protected HTTP writes according to the [contract register](docs/api-contract.md). Keep PostgreSQL and Redis private. Run the simulator independently of request traffic. Give workers scoped credentials and separate AI concurrency budgets. Keep provider keys off the client. Monitor commit gaps, replay lag, socket queues and job age. Drain during rollout, reconnect to either hub and rehearse restores. Two hubs reduce single-process failure risk but add pub/sub gaps and reconciliation work.

```mermaid
sequenceDiagram
 participant Fan
 participant Hub
 participant DB as PostgreSQL
 participant Bus as Redis
 Fan->>Hub: Connect with matchId and last applied seq
 Hub->>Bus: Subscribe and start buffering
 Hub->>DB: Read committed head H
 DB-->>Hub: H and ordered suffix through H
 Bus-->>Hub: Concurrent live notifications
 Hub-->>Fan: Replay through H
 Hub->>DB: Repair gaps and reconcile head
 Hub-->>Fan: Drain contiguous buffered events above H
 Hub-->>Fan: Continue live on same writer
```

See [socket protocol](docs/websocket-protocol.md) for overflow and cleanup. The API may broadcast chat only after the moderation verdict and durable commit. [AI architecture](docs/ai-architecture.md) separates that decision from asynchronous ball commentary and summaries.

## Prediction settlement (PHASE-05)

API submissions and advancement share the match-row lock. Only the next unstarted
over of the active innings accepts a fan's choice. The shared transition helper
can open the first innings/cycle before its first delivery without generating a
ball. The first physical delivery locks that over, including wides/no-balls.

The scoring transaction settles full six-legal-ball overs using persisted team
runs including extras. Choices store one immutable award; pending-only updates
make retries idempotent. Innings completion voids remaining pending choices with
zero points. The public leaderboard aggregates settled choices for the latest
cycle and sorts points descending, UUID ascending for ties. Existing ball frames
trigger REST refresh after over/innings completion; settlement is already committed
when the frame becomes visible. No new WebSocket frame or separate cache is needed.
See [PHASE-05 rules and evidence](docs/phase-05-report.md).

## PHASE-07 browser integration

The home page renders a client match centre beneath the existing authentication
provider. Match selection remounts its connection scope. useMatch initializes from
validated REST snapshots/history, preserves a contiguous ball cursor, and opens
native WebSocket replay from that cursor. Gaps/invalid frames close the socket
and retry with capped jittered exponential backoff. Cleanup aborts requests and
closes sockets/timers; stale scores remain visible during connection failures.

Chat/commentary history is fetched after socket open and merged by stable identity;
commentary uses updatedAt and source to replace fallback safely. Supplemental
frames never advance the ball cursor. Retained ball/chat/commentary arrays are
bounded by NEXT_PUBLIC_HISTORY_LIMIT. Initial full ball history is still an
unbounded HTTP payload under the existing backend contract. Leaderboards refresh
on connection, cycle, over/innings completion and accepted predictions, with
coalesced reads and cycle/version guards. Match metadata refreshes on transitions.

useAction performs explicit authenticated writes with cancellation, a synchronous
in-flight guard and safe HTTP errors; 401 expires the in-memory session. Chat
writes are never automatically retried. Tokens remain absent from storage and
socket URLs. No backend contracts/services or dependencies changed.
See [PHASE-07 report](docs/phase-07-report.md) for acceptance limits.
