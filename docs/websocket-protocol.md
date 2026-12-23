# Native WebSocket protocol (planned M3 and G1)

PHASE-03 provides the durable `ballEventSchema`, JSON-safe contiguous per-match
sequences, and full REST suffix reads. `advanceMatch` resolves only after commit.
No WebSocket endpoint, fan-out, Redis Pub/Sub, or outbox is implemented. The
following handshake/publication design remains future work; ball identity and
cycle/innings/over fields are already persisted for that integration.

Official URL `/ws?matchId=<id>&since=<seq>`. Each delivery is JSON with `"type":"ball"` and increasing integer `seq`. Deliver every missed ball in order before live ones. Every fan of the match must receive each live ball within one second. No extra required query fields, headers or application handshake.

## Proposed connection and ordering

Use the existing HTTP upgrade boundary with ws and WSS in deployment. Validate W in [contracts](api-contract.md), subscribe only to matchId, limit connections and frame sizes. Keep writes on authenticated HTTP. Proposed ball fields are matchId, cycleId, innings, over, legal, runs, extras, wicket, scoreAfter and recordedAt alongside type and seq. Keep personal data out. Use positive contiguous per-match sequences starting at one, zero as initial cursor. Guard JS safe integer range. Preserve seq across reconnects, restarts and cycles.

1. Load a score snapshot with its exact lastSeq or start empty at zero. Persist client state and applied cursor together. On failure reconnect with bounded jittered backoff from that cursor.
2. Register a bounded per-socket live buffer **before** reading a committed PostgreSQL high-water mark H. Confirm hub subscription first or use database polling during Redis failure.
3. Stream ordered database pages where since < seq <= H. Advance only on the next contiguous event. Discard buffered duplicates through H. Concurrent commits above H stay buffered.
4. Drain in sequence. On a gap, hold higher frames and read missing rows from PostgreSQL. Recheck durable head. In one synchronous dispatcher turn switch an empty buffer to live mode. Use the same serialized writer throughout. Never allow new frames to overtake queued replay.
5. Client drops already applied seq, pauses on gaps and repairs via D or reconnect. Persist only after application. Delivery can repeat across connections. Require one application per seq. Do not prune required replay history.

## Failure handling and scale

Commit ball and outbox together. Retry publishing after crashes. Both API instances subscribe to Redis pub/sub by match and distribute locally. Redis pub/sub is not durable storage. Deduplicate retries and periodically compare each hub cursor with the PostgreSQL head even without notifications. Refill gaps in order, including after Redis recovery. Poll per active match during outage and measure latency impact. On database failure stop advancing, show stale status and resume from durable data.

Use configurable ping/pong deadlines, queue byte and age limits, and socket bufferedAmount. On overflow close for retry (proposed 1013), never silently skip a delivery. On close, timeout or shutdown cancel queries/timers, release buffers, remove listeners and unsubscribe when the last fan leaves. Bound concurrent replay work and isolate slow sockets.

## Optional proposed notifications

- `chat` carries matchId, messageId, author display name, text and timestamp only after approval and commit.
- `commentary` carries matchId, ballSeq, version, source and text. Attach by ball identity even if late.
- `leaderboard` carries matchId, cycleId, version and entries after settlement.

Keep these independent of ball seq. Deduplicate by ID/version. Refresh standings via R and rehydrate chat and commentary from persisted snapshots on reconnect (snapshot extensions still to design). Defer supplemental frames while replaying. Test handoff races and outages per [performance plan](performance-plan.md).
