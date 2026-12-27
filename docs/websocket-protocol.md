# Native WebSocket protocol (M3 and G1)

Implemented by PHASE-04 using native `ws`. See [ADR-007](decisions/ADR-007.md) and
[measured acceptance](phase-04-report.md). No Socket.IO handshake or login required.

## Endpoint and frames

`/ws?matchId=<id>&since=<seq>` on the API HTTP server. For the current local API
port: `ws://localhost:4000/ws?matchId=demo&since=0`; repository default is 4000.
Use WSS behind an upgrade-capable HTTPS proxy in production.

matchId is required and must match `[a-zA-Z0-9_-]{1,64}`. since defaults to zero;
when supplied it must be canonical decimal digits, 0 through JS MAX_SAFE_INTEGER,
and no greater than the committed match head. Duplicate/unknown query keys,
URL tokens, extra subprotocols and fragments are rejected. Browser Origin must
exactly equal WEB_ORIGIN; native clients without Origin are allowed.

Each message is the existing flat `ballEventSchema`: `type: "ball"`, `seq` at
the root, match/cycle/innings/over IDs, innings, over, ballInOver, physicalDelivery,
participants, outcome, legal, batRuns, runs, extras, wicket, scoreAfter,
firstOfOver, overComplete, inningsComplete and recordedAt. This is the actual
persisted JSON, with schema and row identity validation; there is no new envelope.
See the [report](phase-04-report.md#actual-frame) for a captured complete frame.

## Rejections and close behavior

Before upgrade, errors have JSON `{error:{code}}` and Connection: close. They are
transport rejections, separate from the unchanged Express request-ID error shape.

| Status | Codes                                                                |
| ------ | -------------------------------------------------------------------- |
| 400    | INVALID_QUERY, INVALID_CURSOR (ahead), UNSUPPORTED_PROTOCOL          |
| 403    | ORIGIN_FORBIDDEN                                                     |
| 404    | NOT_FOUND (path), MATCH_NOT_FOUND                                    |
| 429    | UPGRADE_LIMIT                                                        |
| 503    | CONNECTION_LIMIT, UPGRADE_TIMEOUT, STREAM_UNAVAILABLE, SHUTTING_DOWN |

After 101, incoming application messages close with 1008 (read-only); oversized
frames close with 1009. Slow outgoing consumers receive 1013, server shutdown 1001. Close grace expiration or missing heartbeat pong terminates TCP, which can
appear as 1006 to clients. ws validates native frames. Compression is disabled.

## Ordering and recovery

Each socket stores its last enqueued sequence. The dispatcher reads bounded
persisted pages, sends only the next contiguous event, and shares pages among
fans of the same match. Replay and live use one serialized durable catch-up path;
they cannot race two independent writers. A bounded match cache and scalar Redis
high-water hint replace an unbounded live notification queue. Missed and repeated
Redis hints are harmless: each active match is reconciled against PostgreSQL at
the configured interval. No aggressive per-fan polling is introduced.

Retain application state and last successfully applied seq together. Reconnect
with that cursor using capped jittered backoff. A socket send is not a client
acknowledgement. Deduplicate across connections; apply only N+1, reconnect or use
the full REST suffix on a gap. Sequences never reset across innings/cycles/restarts.
For example since=100 yields 101 onward, in order. No exactly-once network claim.

## Configuration

Defaults are safe local starting points, not measured production capacity.
All are centrally validated; .env.example documents names. Both APIs must share
WS_CHANNEL, database and Redis. Secrets never enter this protocol.

| Setting                 | Default         | Valid bounds/meaning                                 |
| ----------------------- | --------------- | ---------------------------------------------------- |
| WS_CHANNEL              | krikpulse:balls | krikpulse: prefix; 1–100 suffix letters/digits/:/_/- |
| WS_MAX_CONNECTIONS      | 1000            | 1–100000, includes pending upgrades                  |
| WS_UPGRADES_PER_SECOND  | 100             | 1–10000, per-process fixed window                    |
| WS_MAX_PAYLOAD_BYTES    | 1024            | 128–65536                                            |
| WS_MAX_BUFFERED_BYTES   | 65536           | 4096–1048576, includes next frame                    |
| WS_REPLAY_BATCH         | 100             | 1–500                                                |
| WS_REPLAY_BUFFER_EVENTS | 200             | 1–2000; at least batch size                          |
| WS_RECONCILE_MS         | 250             | 50–10000; outage delivery fallback                   |
| WS_HEARTBEAT_MS         | 15000           | 100–60000; missing pong at next sweep terminates     |
| WS_CLOSE_TIMEOUT_MS     | 1000            | positive timer-safe integer                          |
| WS_UPGRADE_TIMEOUT_MS   | 5000            | positive timer-safe integer                          |
| WS_METRICS_MS           | 30000           | 1000–3600000                                         |
| PUB_BATCH               | 50              | 1–500; bounded concurrent publications               |
| PUB_POLL_MS             | 100             | 25–10000                                             |
| PUB_LEASE_MS            | 15000           | 100–600000; greater than command timeout             |
| PUB_COMMAND_TIMEOUT_MS  | 3000            | positive timer-safe integer                          |
| PUB_RETRY_BASE_MS       | 250             | 50–30000                                             |
| PUB_RETRY_MAX_MS        | 5000            | 50–60000; at least base                              |

Redis connection/idle timeout uses REDIS_TIMEOUT_MS (default 5000); pings use half
that interval. Command queue capacity is PUB_BATCH+2. Retry delays use half-to-full
capped exponential jitter. API_SHUTDOWN_TIMEOUT_MS is the outer process deadline;
deployment must budget it above configured close/query/publication durations.

Operational metrics are logs, never a public endpoint: active fans/matches,
publication acknowledgements/retries/backlog, Redis readiness, replay deliveries,
duplicate hints, reconciled rows above the last hint (`repaired`, including replay),
slow closes, total frames and recordedAt latency sum/max. Latency here includes
historical replay and is not a live-performance histogram. The acceptance harness
measures steady-state distributions separately. Health remains exactly
`{"status":"ok"}`. Leaderboard frames are not implemented.

## PHASE-06 supplemental events

The same public read-only connection now also carries `{type:"chat",message}`
and `{type:"commentary",commentary}`; DTOs are documented in the
[API contract](api-contract.md#phase-06-chat-and-ai). Ball frames and their `since`
cursor remain unchanged. Clients must dispatch by type before applying ball
sequence checks. Commentary may arrive before its referenced ball during replay;
retain it by ballSeq until the ball is available.

Chat/commentary commits append MatchUpdate under the match lock. Each active hub
reads bounded shared pages using a separate per-connection cursor; Redis chat
hints accelerate reconciliation. Commentary and missed hints are recovered by
the existing periodic PostgreSQL poll. Socket buffer limits apply to all frames.
Supplemental events do not consume ball sequence numbers.

On reconnect, open the socket first, then fetch bounded GET chat/commentary history.
Merge chat by message.id and commentary by (matchId,ballSeq), keeping the latest
updatedAt. The socket starts supplemental delivery from its connection-time head;
`since` replays balls only. History returns at most SOCIAL_HISTORY_LIMIT entries,
not a guarantee to replay every older chat/update. No cross-type ordering beyond
each stream is promised; no unbounded per-fan queue is introduced.
