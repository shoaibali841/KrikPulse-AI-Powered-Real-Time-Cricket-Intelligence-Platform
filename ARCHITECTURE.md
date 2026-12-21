# KrikPulse architecture

## Implemented foundation

Three applications share strict ESM TypeScript packages in a pnpm/Turbo workspace.
Next serves a static branded landing page. Express exposes process liveness only.
A separate Node HTTP server owns startup/shutdown and reserves the future upgrade
boundary. The worker remains idle with signal handlers. PostgreSQL and Redis are
local Compose services; the apps do not connect to them yet.

```mermaid
flowchart LR
  Fan[Fan browser] --> Web[Next.js landing page]
  Client[HTTP client] --> API[Express health API]
  Web -. future REST and native WebSocket .-> API
  API -. future durable transactions .-> DB[(PostgreSQL)]
  API -. future pub/sub .-> Redis[(Redis)]
  Worker[Idle worker] -. future simulator .-> DB
  Worker -. future BullMQ jobs .-> Redis
  Worker -. future provider requests .-> AI[AI provider]
```

Solid arrows describe implemented request paths. Dotted arrows are proposals.

## Responsibilities and boundaries

| Unit           | Responsibility                                                                          |
| -------------- | --------------------------------------------------------------------------------------- |
| web            | Presentation, accessible interaction, future connection/replay state; no server secrets |
| api            | HTTP lifecycle, future auth/authorization, transactions, fan-out and input validation   |
| worker         | Future simulator scheduling, asynchronous commentary and innings-summary jobs           |
| cricket-engine | Future pure deterministic scoring/rules; no I/O or AI                                   |
| contracts      | Shared validated wire schemas; only health exists today                                 |
| database       | Prisma schema/configuration, future client lifecycle and persistence                    |
| ai             | Future server-only provider abstraction with grounded inputs, timeouts and budgets      |
| config         | Validated consumed runtime settings; no global import-time server initialization        |
| logger         | Structured metadata logging; callers must exclude user payloads and secrets             |

Create `modules`, `middleware`, `websocket`, `features`, `hooks`, `stores`,
worker `simulator/commentary/summary/jobs`, and e2e/load fixtures only as behavior
is implemented. Empty directory trees and mock working features are intentionally absent.

## Proposed data model - not migrated

See the [proposed ER diagram and constraints](docs/data-model.md). A stable match owns multiple cycles. Each cycle has innings and overs. A delivery belongs to an over and is uniquely identified by match and seq. Preserve seq across cycles. Refer to [scoring and simulator rules](docs/cricket-rules.md).

## Proposed real-time strategy

A worker claiming a due tick under a match-row lock uses a database transaction to allocate a
persistent sequence and update cricket state. Do not rely on wall clocks,
in-memory counters or PostgreSQL sequence allocation alone for commit ordering.
A match-row lock can serialize sequence allocation with commit. Persist an outbox
record in the same transaction. Redis pub/sub fans committed events to API
instances; PostgreSQL remains the durable truth.

The demo must produce at least one delivery every three seconds. Every ball must reach all 50 deployed clients within one second. Measure every pair using the [performance protocol](docs/performance-plan.md).
Use bounded socket buffers, disconnect slow clients safely, and apply origin checks
and validate public read subscriptions at upgrade. Redis loss must not lose durable events.

## Proposed reconnect replay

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

Before public deployment: implement password hashing/auth/authorization, abuse
limits, WebSocket authentication, CSRF analysis for the chosen token transport,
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
requires eventual UI updates and retry-safe jobs. The model-free database package
avoids premature migrations; client generation is deferred until models exist.

See ADR-001 through ADR-004. All future strategies remain proposals; no throughput,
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

## Proposed prediction settlement

API and simulator lock match then over in the same order. A fan insert must win before the first delivery closes the window. Unique fan and over prevent a second choice. Completion writes a durable settlement intent. The worker calculates team runs from the over, records at most one award per prediction and commits a versioned publication intent. Hubs broadcast cycle totals. Clients can refresh the leaderboard after a gap. Keep ambiguous points and partial-over treatment under review.
