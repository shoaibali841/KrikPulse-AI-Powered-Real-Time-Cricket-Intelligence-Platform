# PHASE-04 implementation and acceptance report

Date: 2026-12-26, Asia/Calcutta. Branch: main. Baseline: a9e45df.
Status: **GO for commit preparation** after GIT-04 human transport acceptance,
subject to the limitations below. This is local backend acceptance, not deployment
approval. Human-reported evidence is explicitly separated from automated checks.

## Executive summary

Implemented native WebSockets, durable committed-event publication using Ball
metadata, Redis cross-instance hints, ordered reconnect replay, bounded resource
handling and automatic realtime Redis recovery. PostgreSQL remains authoritative.
The unchanged simulator produced 29 deliveries during the final 60.014-second
observation. Two independent API processes served 25 clients each: all 1,450
expected deliveries arrived with zero missing, duplicate or out-of-order sequences,
zero unexpected disconnects and maximum recordedAt-to-receive latency of 149 ms.

All 126 existing tests were preserved; the completed full run passed 145 tests
across eight files. The final test-only cleanup adjustment is checked separately.
No full match UI, predictions, chat, AI features or later phase was implemented.

## Preflight and historical interruption

On December 24, Docker's Linux engine returned HTTP 500 and PostgreSQL/Redis were
unreachable; implementation stopped. That historical NO-GO is superseded by this
report. On December 26 the existing Compose services were started without deleting
volumes, and both became healthy. The two original migrations were current.
The existing krikpulse_test_auth database was used; no database was created/reset.

Initial approved baseline was clean main at a9e45df. Resumption found only the
earlier preflight report and AI-log edits; those historical records are preserved.
No Git index/history changes were made. CI-03 success for a9e45df is
human-confirmed screenshot evidence supplied in the brief, not an independently
fetched workflow. PHASE-04 hosted CI remains pending. Human transport acceptance
was subsequently supplied in GIT-04 below.

An automatic approval-review usage-limit error interrupted the final read-only
cleanup check. It did not establish an unsafe action. After the user authorized
continuation, that check succeeded through the normal approval mechanism.

## Architecture and publication reliability

See [ADR-007](decisions/ADR-007.md) and [protocol/configuration](websocket-protocol.md).

- Ball already contains the durable validated event and unique match/sequence
  identity. New defaulted publication metadata makes intent atomic with scoring.
- Due claims use parameterized SQL, SKIP LOCKED, expiring UUID leases and fenced
  acknowledgement/retry writes. Multiple API publishers can race safely.
- A crash after Redis publication but before acknowledgement can repeat a hint.
  This is at-least-once notification, not exactly-once distributed delivery.
- Dedicated Redis publishing/subscribing clients are separate from auth limiting.
  Small validated matchId/seq hints never supply score data.
- One bounded dispatcher reads ordered PostgreSQL pages for active matches.
  Pages/cache are shared among fans; a rotating fan selects work so deep replay
  does not monopolize a match. One serialized writer handles replay and live.
- Redis wakes the dispatcher immediately; periodic reconciliation repairs missed
  hints. Socket cursors accept only the next contiguous persisted sequence.
- Disconnects and blackholes exercise bounded timeout/retry/reconnect behavior.
  Worker scoring does not depend on Redis. Pending events remain durable.
- Retain required Ball history. Fixed publication metadata stays with each row;
  the partial pending index excludes acknowledged history. There is no second
  indefinitely growing outbox payload or automatic deletion policy.

## Migration and data preservation

Added migration `202612260001_ball_publication`; prior migrations are unchanged.
It adds publishedAt, publishAttempts, nextPublishAt, leaseToken and leaseUntil,
nonnegative-attempt and paired-lease constraints, and a pending-publication index.
Existing Ball rows become pending without changing their events or sequences.

Applied first to krikpulse_test_auth, then validated with real integration tests.
Only after that did `pnpm db:deploy` apply it to the normal krikpulse database.
Normal migration status and the isolated migration records confirm all three
migrations applied. Before/after fingerprints matched for all pre-existing cricket
records: two teams, 22 players, one match/cycle/innings, four overs and 28 balls;
user count remained zero. Test fixtures were unique and cleanup was restricted to
owned records. Existing demo/history and environment files were preserved.

## Native WebSocket contract

Public endpoint: `/ws?matchId=<id>&since=<seq>`, with optional since defaulting to
zero. The flat ball schema is unchanged; seq remains at the root. HTTP health,
auth, current-role RBAC, REST history and admin advancement contracts are preserved.

Exact path, match identity/existence, canonical safe nonnegative cursor, committed
head, duplicate/unknown parameters, Origin and admission limits are checked before
upgrade. Browsers must match WEB_ORIGIN; native clients may omit Origin.
No URL JWT, write message, new application handshake or Socket.IO dependency.

### Actual frame

Captured from the final real simulator/load run, not invented example data.
Its isolated fixture was removed by owned-fixture cleanup after verification.

```json
{
  "outcome": {
    "kind": "bat",
    "runs": 2
  },
  "legal": true,
  "batRuns": 2,
  "runs": 2,
  "extras": {
    "wides": 0,
    "noBalls": 0,
    "byes": 0,
    "legByes": 0
  },
  "wicket": null,
  "strikerId": "686705b1-7aaf-42a3-bad4-1ed1322ac1b5",
  "nonStrikerId": "9486bb71-5ec3-41ff-842a-f258ca3686ba",
  "bowlerId": "7716435e-39c0-4cff-b08f-eea8b7745954",
  "over": 1,
  "ballInOver": 1,
  "physicalDelivery": 1,
  "firstOfOver": true,
  "overComplete": false,
  "inningsComplete": false,
  "scoreAfter": {
    "runs": 2,
    "wickets": 0,
    "legalBalls": 1,
    "overs": "0.1",
    "runRate": 12
  },
  "type": "ball",
  "matchId": "ws-5d4fd87a-6017-4f5d-9654-3e9e484cc7d1",
  "cycleId": "e92899d3-ddf0-4ea3-b6e5-5604ee60f8f0",
  "inningsId": "37f38fe7-14fc-4826-b3ab-1f4d2cbde893",
  "overId": "0f7ee2f3-4954-48cd-9ce1-b519b6c1b43b",
  "innings": 1,
  "seq": 1,
  "recordedAt": "2026-12-26T11:33:47.775Z"
}
```

## Security, resource limits and observability

Central Zod validation covers the new configuration and Redis/query contracts.
Queries are parameterized; outgoing persisted events are schema/identity checked.
Connection/pending-upgrade limits, upgrade rate, frame size, outgoing byte limit,
bounded replay/cache and bounded publication batches are configurable. Compression
is disabled. Unexpected client messages close with 1008, oversized frames with 1009,
slow clients with 1013 and shutdown with 1001; forced transport termination may
appear as 1006. Heartbeats remove dead connections.

Redis commands have bounded queue capacity, idle timeout/pings, capped jittered
reconnect and publication timeout. Shutdown stops admission, sockets, timers,
publisher/subscriber work and database resources. Operational counters are
structured logs, not public endpoints; health remains exactly {"status":"ok"}.

The redacted scan covers tracked and untracked project-owned files, checking
configured secret values, private keys, token signatures, generated artifacts and
large files. Only the pre-existing, explicitly local-only .env.example database
placeholders matched current development configuration; their values are not
reproduced here. No new credential/token/private-key exposure was found. No
generated files, real .env files, temporary outputs or files above 1 MiB were in
the Git candidate inventory. Ignore rules cover .env, generated Prisma, builds
and .verification. Test secrets are generated or explicitly isolated fixtures.
The existing scoped Prisma dependency overrides are unchanged.

## Executed checks and evidence

These are newly executed PHASE-04 checks from this session, including before the
usage-limit interruption. Earlier PHASE-03 results are not substituted for them.

| Command/check                            | Result                                                |
| ---------------------------------------- | ----------------------------------------------------- |
| pnpm install --frozen-lockfile           | Passed; lockfile current                              |
| pnpm db:generate                         | Passed, Prisma 7.10.1                                 |
| pnpm test:prepare                        | Additive migration applied to isolated database       |
| Prisma format and pnpm db:validate       | Passed                                                |
| pnpm db:deploy / pnpm db:status          | Normal database migrated, three migrations current    |
| Isolated migration-record inspection     | Three migrations applied                              |
| pnpm typecheck                           | 14/14 tasks successful                                |
| pnpm test                                | 145/145 tests, eight files                            |
| pnpm build                               | 9/9 tasks successful, including Next production build |
| Final API rebuild during realtime:verify | Successful after final dispatcher changes             |
| pnpm audit / pnpm audit --prod           | No known vulnerabilities in either graph              |
| docker compose config --quiet            | Passed                                                |
| Docker health                            | PostgreSQL and Redis healthy                          |

Lint, final API type checking, targeted realtime tests, final documentation
formatting, internal links and git diff --check are recorded in the final
verification note below. Full builds/load tests were not repeated after resumption:
only documentation and the remaining verification were authorized.

During development, a slow-client test initially hit its deliberately shorter
heartbeat deadline; its transport-test timing was corrected. The blackhole test
also needed to await prior publication before asserting the new pending count.
Both corrected scenarios passed. Lint initially included an old ignored
.verification helper; ESLint now excludes that temporary-output directory,
consistent with Git and Prettier. These initial failures are not claimed as passes.

## Automated behavior and failure recovery

Nineteen realtime cases cover malformed/unknown/ahead upgrades, foreign Origin,
ordered two-hub replay during writes, reconnect through a cycle transition,
duplicates and match isolation, missing notification reconciliation, actual Redis
wake-up independent of a ten-second fallback timer, oversized/unexpected frames,
connection limits, missing pongs, slow transport and healthy-peer isolation.

Publication tests cover default intent, transaction rollback of a new intent,
competing claims, expired-lease fencing, persisted retries and abandoned-claim
recovery. The expired lease models an interrupted publisher; it is not a claim
that an OS crash was injected at an exact instruction.

A real TCP proxy disconnects and blackholes only test-owned Redis connections.
Committed balls still reach the fan through PostgreSQL reconciliation; pending
publication is observed, command timeout increments retry evidence, connections
recover without a manual API restart, pending rows drain and ordered delivery
remains complete. Shared Redis was never stopped or flushed.

The full regression suite covers existing authentication, RBAC/admin access,
health/errors, persistent REST history, scoring and producer concurrency. The
load harness uses the actual runSimulator loop and default approximately two-second
cadence. No new browser authentication, keyboard or screen-reader result is claimed.

## Final 50-client measurement

Full machine-readable evidence: [phase-04-load.json](evidence/phase-04-load.json).
Final run supersedes the earlier successful development measurements.

| Measurement                            | Observed                     |
| -------------------------------------- | ---------------------------- |
| Clients / API processes                | 50 / 2, split 25 + 25        |
| Observation                            | 60,014 ms                    |
| Committed / expected / received        | 29 / 1,450 / 1,450           |
| Missing / duplicates / out-of-order    | 0 / 0 / 0                    |
| Unexpected disconnects                 | 0                            |
| recordedAt latency min / mean / P50    | 25 / 82.375 / 85 ms          |
| recordedAt latency P95 / P99 / maximum | 132 / 143 / 149 ms           |
| Latencies above one second             | 0                            |
| Commit-ack latency min / mean / P50    | 16 / 61.959 / 62 ms          |
| Commit-ack latency P95 / P99 / maximum | 103 / 105 / 105 ms           |
| Cadence min / mean / maximum           | 2,014 / 2,078.929 / 2,159 ms |

recordedAt is assigned by PostgreSQL during the scoring transaction, **not the exact
commit timestamp**. This measurement includes remaining transaction time.
Commit-ack reference is the harness timestamp after advanceMatch resolves; it is
also not an exact server commit timestamp. Measurements are local wall-clock
observations and do not establish WAN or deployed latency.

Both API instances logged real Redis notification receipt with 25 active fans and
ready subscribers. Their periodic snapshots recorded 28 and 29 notifications;
these are staggered log snapshots, not assertions about final notification totals.
All 29 persisted events reached every client. A separate test proves Redis wake-up
works without waiting for periodic reconciliation.

Reconnect since=19 returned exactly 20–29. Restarting an actual API process and
reconnecting from 19 returned the same complete suffix. All three owned API child
processes (including the restarted instance) exited with code zero via IPC.
This verifies the Windows IPC shutdown path, **not real Linux signal delivery**.

## Runtime cleanup and storage

After resumption, independent process inspection found no owned acceptance PIDs
16928, 11328 or 14480 and no matching project API/web/worker processes. No listeners
were found on 3000, 4000, 3100, 4100, 4110 or 4111. Existing PostgreSQL/Redis remain
healthy on local ports 5433/6380. No unrelated process or volume was terminated.

| Point                                | C free   | D free    | E free    |
| ------------------------------------ | -------- | --------- | --------- |
| December 26 implementation preflight | 5.73 GiB | 43.94 GiB | 80.18 GiB |
| After build/load work                | 5.70 GiB | 43.87 GiB | 79.95 GiB |
| Final resumed inspection             | 5.56 GiB | 43.93 GiB | 79.86 GiB |

C remained above the two-GiB stop threshold. Temporary verification helpers are
ignored and contain no copied secret values; no unrelated cache cleanup occurred.

## Files and dependencies

Modified: .env.example; README.md; ARCHITECTURE.md; apps/api/package.json and
src/server.ts; package.json; pnpm-lock.yaml; eslint.config.mjs;
packages/config/src/index.ts; packages/contracts/src/index.ts;
packages/database/src/index.ts and prisma/schema.prisma; docs/ai-usage-log.md,
api-contract.md, data-model.md, dependencies.md, implementation-roadmap.md,
requirements.md, test-strategy.md and websocket-protocol.md.

Added: apps/api/src/realtime.ts; packages/contracts/src/realtime.ts;
packages/database/src/publication.ts; the additive migration SQL;
tests/integration/realtime.test.ts; scripts/verify-realtime.mjs;
docs/decisions/ADR-007.md; docs/evidence/phase-04-load.json; this report.
No renamed/deleted project files. The candidate inventory is 20 modified and nine
new files. Existing branding, prior implementations and managed web guidance remain.

Only ws 8.23.4 and @types/ws 8.18.2 were added, pinned in API/root test tooling.
Existing Redis, Prisma, Zod, logger and Vitest are reused. No unrelated upgrade.

## Human verification

Current configuration reads API port **4000**, WEB_ORIGIN **http://localhost:3000**,
and public WebSocket **ws://localhost:4000/ws**. The earlier 3100/4100 testing ports
are not the current environment. No application is left running.

From Windows CMD in D:\KrikPulse, run API and worker in separate terminals against
the already validated isolated database, using process-only overrides:

```bat
cd /d D:\KrikPulse
node --env-file=.env --input-type=module -e "import {spawn} from 'node:child_process'; import {parseTestDatabaseEnv} from './packages/config/dist/index.js'; const db=parseTestDatabaseEnv({...process.env,NODE_ENV:'test'}); spawn(process.execPath,['dist/server.js'],{cwd:'apps/api',stdio:'inherit',env:{...process.env,NODE_ENV:'test',DATABASE_URL:db.DATABASE_URL}});"
```

```bat
cd /d D:\KrikPulse
node --env-file=.env --input-type=module -e "import {spawn} from 'node:child_process'; import {parseTestDatabaseEnv} from './packages/config/dist/index.js'; const db=parseTestDatabaseEnv({...process.env,NODE_ENV:'test'}); spawn(process.execPath,['dist/index.js'],{cwd:'apps/worker',stdio:'inherit',env:{...process.env,NODE_ENV:'test',DATABASE_URL:db.DATABASE_URL}});"
```

Optional existing frontend: `pnpm --filter @krikpulse/web dev --port 3000`.
Check http://localhost:4000/api/health and /api/matches, then inspect actual frames
from ws://localhost:4000/ws?matchId=demo&since=0 with a native WebSocket client.
Verify increasing sequences, reconnect from the last applied sequence, invalid
cursor/origin rejection and continued existing login/logout behavior. The landing
page is not a new live match centre. Keyboard accessibility still needs human work.

Stop application terminals with Ctrl+C and verify:

```bat
netstat -ano | findstr /R /C:":3000 .*LISTENING" /C:":4000 .*LISTENING"
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match 'KrikPulse|dist[/\\](server|index)\.js|next.*(dev|start)' } | Select-Object ProcessId,Name"
```

These launch commands never change the parent DATABASE_URL or .env. Closing them
restores the normal launch behavior; no database reset/restoration command is needed.
The load harness remains available as `pnpm realtime:verify`; do not run competing
test publishers with different channels against the same test database.

## Final verification note

Resumed checks on December 26 completed successfully: `pnpm lint`,
`pnpm --filter @krikpulse/api typecheck`, and the targeted realtime suite
(19/19 tests, 9.73 seconds). This verifies the final test-only cleanup adjustment;
the earlier full 145-test pass and final 50-client measurement were retained.
`pnpm format:check` passed repository-wide, `git diff --check` passed, and the
116-file redacted scan found no generated/temporary/large candidate artifacts or
broken internal Markdown links/anchors. Its only credential matches were the
intentional existing local-only database placeholders described above.

The Git index remains empty; all implementation/documentation changes are unstaged.
Current branch/HEAD remain main/a9e45df. No heavy build, full suite or load run was
repeated after the usage-limit interruption. No genuine local verification blocker
remains; human/deployment limitations below still apply.

## Remaining limitations and decision

**GO for commit of the local PHASE-04 backend following GIT-04 transport acceptance.**
Deployment acceptance is not granted. Outstanding: frontend review and keyboard accessibility,
hosted PHASE-04 CI, real Linux SIGTERM verification, trusted proxy/WSS configuration,
auth-limiter Redis recovery (distinct from the implemented realtime recovery),
session persistence improvements and bcrypt capacity testing.

No 100,000-client capacity claim: only 50 clients/two local processes were measured.
Many active matches or deep replay cohorts require further capacity testing; the
dispatcher serializes match reads. TLS, distributed clock behavior, regional
network latency, load-balancer behavior and operational retention remain deployment
work. The earlier CI-03 human evidence does not verify this uncommitted phase.

No stage, commit, push, reset, history rewrite or backdating occurred. Stop here
for human review; do not begin PHASE-05.

## GIT-04 human acceptance and pre-commit preparation

The human reports that PHASE-04 transport verification passed. These observations
are supplied human evidence, not a new automated run:

- API started successfully on port 4000; Redis publisher and subscriber both
  reported ready. Worker started successfully in the isolated test environment.
- Simulator produced contiguous sequences 352–376. Maximum observed recordedAt
  delivery interval was 2.137 seconds. HTTP requests returned status 200; the
  supplied evidence does not identify individual HTTP routes.
- Native WebSocket delivered actual persisted ball events.
- Sequence 383 completed an innings at 161/6 after 20 overs. Sequence 384 began
  a new innings at 4/0 after 0.1 overs.
- The previous WebSocket connection reached sequence 414. The human intentionally
  reconnected with since=385 and received all 41 consecutive sequences 386–426.
- Zero sequence gaps, duplicates or ordering errors were observed in that
  reconnect stream. Every reconnect sequence assertion returned PASS. Replaying
  previously seen sequences after intentionally supplying an older cursor is
  expected; this does not imply duplicates within the new stream.

The 2.137-second figure measures observed delivery timestamp intervals, not
WebSocket fan-out latency. The prior 50-client latency measurements remain the
automated evidence. No human verification of frontend accessibility, invalid
upgrade rejection, deployment or hosted CI is claimed.

Fresh lightweight checks found 20 modified and nine untracked candidate files,
with no renames/deletions and an empty Git index on main/a9e45df. The 116-file
redacted scan found no generated artifacts, large candidates, broken internal
links or new exposed secrets; only the existing explicitly local-only database
placeholders in .env.example matched configuration. Process inspection found no
matching project API/web/worker Node processes and no listeners on 3000, 4000,
3100, 4100, 4110 or 4111. This is cleanup evidence, not proof of graceful shutdown.

The existing 145-test pass, final 19-case targeted pass, production build, type
checks, dependency audits and 50-client load evidence were reused. No tests,
builds, load runs, migrations or database modifications were performed for GIT-04.
Documentation formatting and git diff --check are the final pre-commit checks.
The staging commands supplied with this handoff cover the complete candidate
inventory; no staging, commit or push was executed. **GO for commit**, with the
deployment and human-accessibility limitations above retained. Await human approval.
