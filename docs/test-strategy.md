# Evidence plan

## PHASE-04 executed coverage

The 126 existing tests are preserved. Native ws integration adds validation,
two hubs, replay during writes, ordered reconnect, notification deduplication,
match isolation, missing-hint reconciliation, frame/message limits, connection
limits, missing pong cleanup, backpressure and healthy-peer isolation. Publication
tests verify default intent, rollback, competing claims, expired-lease fencing,
retry and recovery. A test-owned TCP proxy drops/blackholes only the new hub's
Redis connections; PostgreSQL scoring continues and pending rows drain after
automatic reconnect. Shared Redis is never stopped or flushed.

Run `pnpm test:prepare` and `pnpm test` against the existing explicitly isolated
database. CI already provides real PostgreSQL/Redis; no service change is needed.
Run `pnpm realtime:verify` separately, without concurrent tests/publishers using
different channels on that same database. It starts two independent API processes,
25 native clients on each, and the real simulator loop at its unchanged two-second
cadence for 60 seconds. It captures actual delivery/order/latency/cadence metrics,
Redis subscriber counters, reconnect and process restart; child shutdown uses IPC.
Unique fixture cleanup is limited to owned test records. The normal DATABASE_URL
and environment files are preserved. No full UI, hosted CI or Linux signal proof
is inferred. See [measurements and limitations](phase-04-report.md).

Historical PHASE-01A evidence only. Vitest and Supertest passed 26 cases across tests/contract/config.test.ts (16), tests/contract/health.test.ts (4) and tests/integration/api.test.ts (6). These cover environment boundaries, strict H response, errors, limits, CORS, headers, IDs and safe logging. No business feature, deployed load or future test result is claimed.

## Planned acceptance matrix

Apply the individual success, error and retry cases in the [contract register](api-contract.md) to every key. Assert HTTP method, path, query, JSON shape, status, authorization and absence of sensitive output. Test real PostgreSQL transactions and Redis across processes with isolated databases. Keep deterministic provider fixtures in tests and verify live AI separately.

| ID and contract | Unit                                                          | Integration and contract                                                                                     | Browser or human end-to-end                                                                         | Load or fault case                                    |
| --------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| H               | Strict status                                                 | Exact body and errors                                                                                        | Deployed health smoke                                                                               | Probe during fan-out                                  |
| M1 S L X        | Identity normalization, token expiry, role policy             | Unique email race, forged/expired token, fan denied and admin allowed                                        | Signup, login, reload, restricted controls and direct access                                        | Burst login throttling                                |
| SIM M X         | Tick deadline and transition                                  | Two workers, rollback, restart, repeated admin calls                                                         | Open demo without intervention across loops                                                         | Soak cadence and kill worker                          |
| M2 M D          | Legal count, wides, no-balls, wickets, strike, chase and rate | Rebuild from every prefix, cursor exclusivity, cross-cycle suffix                                            | Compare score to timeline after reload                                                              | Long suffix under writes                              |
| M3 D W          | Gap, duplicate and ordering reducers                          | Inject commit at every handoff step, heartbeat expiry and cleanup                                            | Lose network during replay, rejoin twice                                                            | [All deployed scenarios](performance-plan.md)         |
| M4 P R W        | All nine bucket pairs, 5/6 and 10/11 boundaries, void policy  | Concurrent fan writes against first ball, rerun settlement after crash                                       | Two fans watch lock and ranking update                                                              | Many simultaneous attempts, one winning write per fan |
| M5 C W          | Sliding-window expiry and moderation schema                   | Five accepted, sixth rejected, test exact 10s boundary, abuse 422, timeout, isolate matches                  | Two tabs see approved text only                                                                     | Split rate attempts across hubs under chat flood      |
| M6 Q W          | Batter aggregation, ties, missing evidence and false numbers  | Inject malicious prompts, delay provider, replay jobs, verify one grounded line per seq and explicit refusal | Ask known and unknown questions and distinguish fallback                                            | Saturate AI while verifying M3 and backlog recovery   |
| M7 all          | View-state transitions                                        | Reconcile snapshot and events after errors                                                                   | Narrow viewport, zoom, focus, keyboard, screen reader, contrast, loading/empty/error/offline states | Check responsiveness under bursts                     |
| G1 W D          | Deduplication and watermarks                                  | Kill one hub and drop final Redis event                                                                      | Reconnect through other replica                                                                     | Repeat 50-client test split across hubs               |
| G2 M            | Three highlight schema                                        | Duplicate close jobs, reject unsupported claim                                                               | Read final summary after refresh                                                                    | Concurrent close and commentary                       |
| B1              | Event eligibility                                             | Revoked devices, repeated delivery                                                                           | Grant, deny and revoke on real device                                                               | Wicket burst deduplication                            |
| B2              | Cache versioning                                              | Offline storage and private data exclusion                                                                   | Offline reload and stale label then online catch-up                                                 | Many reconnects after outage                          |
| B3 Q            | Transcript handling                                           | Speech denied, unavailable and ambiguous                                                                     | Voice and typed questions give consistent facts                                                     | Reuse Q limits                                        |
| SUB             | Description limits                                            | CI, history and secret checks                                                                                | Clean incognito walkthrough on submitted links                                                      | Uptime probes through January                         |

Record build SHA, configuration without secrets, test data provenance, failures and retests. Run migration from empty storage and upgrade a populated copy. Simulate transaction failure before and after commit. Use controlled clocks for boundary tests. Run browser automation plus actual assistive technology. On release test HTTPS, WSS, H, sign-in, demo cadence, replay, picks, chat and AI from an independent network. Reject release evidence based solely on mocked providers.
