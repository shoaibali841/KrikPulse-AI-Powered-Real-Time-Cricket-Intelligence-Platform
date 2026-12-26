# KrikPulse architecture

## Implemented foundation

Three applications share strict ESM TypeScript packages in a pnpm/Turbo workspace.
Next serves the branded landing page and signup/login forms with in-memory sessions.
Express exposes process liveness, PostgreSQL-backed bearer authentication and match REST APIs.
A separate Node HTTP server owns startup/shutdown and the native WebSocket upgrade
boundary. The worker advances persistent demo cricket with signal handlers. PostgreSQL and Redis are
local Compose services; the API uses PostgreSQL for users and Redis for auth limits.

```mermaid
flowchart LR
  Fan[Fan browser] --> Web[Next.js landing and auth pages]
  Client[HTTP client] --> API[Express health, auth and match API]
  Web -->|Authentication REST| API
  API -->|Users, roles, match reads and admin advancement| DB[(PostgreSQL)]
  API -->|Authentication limits| Redis[(Redis)]
  Worker[Cricket simulator] -->|Locked atomic delivery| DB
  Client -->|Native WebSocket| API
  API -->|Committed Ball claims and ordered replay| DB
  API <-->|Publication hints| Redis
  Worker -. future BullMQ jobs .-> Redis
  Worker -. future provider requests .-> AI[AI provider]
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
There is no runtime seed or AI behavior. PHASE-05 adds persistent predictions and settlement.

| Unit           | Responsibility                                                                           |
| -------------- | ---------------------------------------------------------------------------------------- |
| web            | Presentation, accessible interaction, future connection/replay state; no server secrets  |
| api            | HTTP lifecycle, authentication/authorization, native WebSockets and reliable publication |
| worker         | Persistent simulator scheduling; future commentary and innings-summary jobs              |
| cricket-engine | Pure deterministic scoring/rules; no I/O or AI                                           |
| contracts      | Shared health, authentication, cricket state and delivery schemas                        |
| database       | User/cricket schema, migrations, client lifecycle and locked PostgreSQL advancement      |
| ai             | Future server-only provider abstraction with grounded inputs, timeouts and budgets       |
| config         | Validated consumed runtime settings; no global import-time server initialization         |
| logger         | Structured metadata logging; callers must exclude user payloads and secrets              |

Create `modules`, `middleware`, `websocket`, `features`, `hooks`, `stores`,
worker `simulator/commentary/summary/jobs`, and e2e/load fixtures only as behavior
is implemented. Empty directory trees and mock working features are intentionally absent.

## Data model

The User model is migrated for M1. [Authentication architecture](docs/authentication.md)
documents fields, constraints, password/token policy, rate limits and provisioning.
Team, Player, Match, MatchCycle, Innings, Over and Ball are implemented for M2/SIM.
Chat and AI models remain proposals. Predictions now persist choices and awards. Ball publication metadata now
provides the durable outbox without a separate event table.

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

## Proposed AI grounding

Deterministic code owns scoring and prediction settlement. AI commentary runs
after ball commit and never delays fan-out. Answers receive only authorized match
facts with explicit sequence/innings ranges; unsupported questions get a clear
insufficient-evidence response. Persist model/prompt version and source range.
Treat chat/question text as untrusted content; never grant tools or expose secrets.
Use timeouts, retry limits, deduplication, token budgets, moderation and deterministic
fallbacks. No provider is called in this phase.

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
users and cricket models, including PHASE-04 Ball publication metadata; future domain migrations follow their feature phases.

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
