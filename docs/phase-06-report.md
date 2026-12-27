# PHASE-06: Live chat and grounded match AI

2026-12-27. Baseline main/d185c8a, initially clean. **GO for human review of the
backend; real Gemini acceptance remains pending.** No PHASE-07 work.

## Implementation

M5 adds fan-only POST /api/matches/:id/chat with strict normalized input, shared
Redis five-attempt/ten-second limiting, AI verdict rejection with 422 and safe
503 on moderation/Redis failure. Accepted messages and realtime intent commit
atomically. Public bounded history excludes private account fields.

M6 adds a server-only Gemini adapter, independent durable commentary processing,
and fan-only POST /api/matches/:id/ask returning {answer}. Gemini selects verified
fact IDs; server code renders their sentences. This constrained AI selection
prevents invented numbers but is not unrestricted prose generation. Questions use
only a consistent current-cycle match snapshot. Unsupported selections explicitly
report unavailable; invalid responses fail safely. Model relevance and moderation
quality still require real-provider review.

Ball defaults enqueue commentary, with bounded SKIP LOCKED claims, expiring UUID
leases and fenced completion. Slow/failed AI holds no scoring lock. A labelled
fallback remains retryable and is replaced at the same match/ballSeq identity
when AI succeeds. Fallback is not counted as AI coverage. Chat/commentary use
separate compatible realtime types and a durable MatchUpdate cursor; existing
ball frames, sequence allocation and ordered replay are unchanged. Connect before
fetching bounded history and merge by stable IDs as documented in the
[protocol](websocket-protocol.md#phase-06-supplemental-events).

## Migration and verification

Additive 202612270001_social_ai adds ChatMessage, Commentary, MatchUpdate and
commentary work/cursor columns. It was applied to krikpulse_test_auth first, then
the normal development database after isolated verification. Five migrations are
applied. Before/after fingerprints of all pre-existing cricket/prediction records
matched, including 28 normal-database balls; user count was unchanged. No resets,
shared Redis flushes, saved environment edits or unrelated data cleanup occurred.
Only unique test-owned fixtures were removed by automated checks.

No new external dependency or SDK: existing Zod and workspace packages were linked
with an offline pnpm operation (zero downloads). Scoped dependency overrides remain
unchanged. Lockfile changes are workspace imports only.

Newly executed checks:

- Focused PHASE-06 tests: 10/10 passed in 4.67 seconds, real PostgreSQL/Redis with
  controlled AI responses. Authentication, normalization, shared limits, rejection,
  persistence, two-hub delivery, delayed AI, fallback recovery, lease fencing,
  grounded/refused/injected questions, provider timeout/quota and response bounds.
- Full regression: 168/168 tests in ten files, 21.91 seconds, retaining all 158
  existing cases. One initial cross-instance focused test timed out; it passed
  alone, in the focused suite and in the full regression. Cause not established.
- Typecheck: 15/15 tasks. Production build: 9/9 tasks, including final API startup
  code. Lint passed after correcting a constant binding; Prisma validation passed.
- Transport materially changed, so the existing 50-client/two-process load harness
  ran once: 60.004 seconds, 29 committed balls, 1,450/1,450 deliveries, zero gaps,
  duplicates or ordering errors. RecordedAt latency p95 146 ms, p99 182 ms,
  maximum 183 ms; maximum cadence interval 2,147 ms. Reconnect and API restart
  replayed sequences 20–29. All three spawned API processes exited with code 0.
  This measures ball traffic, not production AI or sustained chat capacity.

Final formatting, whitespace, link and redacted scan results are recorded below.
The PHASE-06 brief reports earlier phases committed/pushed and hosted CI passed,
and PHASE-05 human verification passed; these are supplied human evidence, not
new CI checks. No human PHASE-06 result is claimed.

## Provider configuration

Privately configure GEMINI_API_KEY and GEMINI_MODEL in the ignored local .env or
process environment for both API and worker. Choose a model available to your
account supporting generateContent JSON-schema output and sufficient token/quota
budget. AI_PROVIDER is gemini. Never paste the key into reports or public commands.
Both key/model were absent during this implementation; **no real Gemini call ran**.
Empty configuration keeps chat/ask unavailable and commentary explicitly fallback.

Validated defaults are in .env.example and packages/config:

| Variables                                                        | Defaults               |
| ---------------------------------------------------------------- | ---------------------- |
| AI_PROVIDER; GEMINI_API_KEY; GEMINI_MODEL                        | gemini; empty; empty   |
| AI_TIMEOUT_MS; AI_RETRIES; AI_CONCURRENCY                        | 3000; 1; 2 per process |
| AI_MAX_OUTPUT_TOKENS; AI_RESPONSE_BYTES                          | 256; 16384             |
| AI_RETRY_BASE_MS                                                 | 250                    |
| COMMENTARY_POLL_MS; COMMENTARY_LEASE_MS; COMMENTARY_RETRY_MAX_MS | 1000; 30000; 60000     |
| SOCIAL_HISTORY_LIMIT; SOCIAL_REDIS_QUEUE_MAX                     | 50; 100                |
| ASK_RATE_MAX; ASK_RATE_WINDOW_MS                                 | 5; 60000               |

Existing DATABASE_URL, TEST_DATABASE_URL, REDIS_URL, JWT_SECRET and API/worker/WS
settings still apply. The mandatory chat limit is a domain constant. Commentary
lease validation requires a duration above the provider retry budget. When changing
AI timeouts/retries, budget API_SHUTDOWN_TIMEOUT_MS and WORKER_SHUTDOWN_TIMEOUT_MS
above them plus database work. Provider errors/responses and user prompts are not
logged. Raw HTML from chat must never be rendered as trusted markup.

## Minimal human verification

Use the separate isolated API/worker Windows CMD launch commands in
[PHASE-04 human verification](phase-04-report.md#human-verification). They preserve
normal DATABASE_URL via child-process overrides. The API defaults to
http://localhost:4000 and ws://localhost:4000/ws?matchId=demo&since=0. No new UI
was added. Use a valid isolated fan bearer in a private TOKEN variable:

```bat
curl.exe -i http://localhost:4000/api/matches/demo/chat
curl.exe -i -X POST http://localhost:4000/api/matches/demo/chat -H "Authorization: Bearer %TOKEN%" -H "Content-Type: application/json" -d "{\"text\":\"Great shot!\"}"
curl.exe -i -X POST http://localhost:4000/api/matches/demo/ask -H "Authorization: Bearer %TOKEN%" -H "Content-Type: application/json" -d "{\"question\":\"What is the current run rate?\"}"
curl.exe -i http://localhost:4000/api/matches/demo/commentary
```

With real Gemini configured, verify accepted chat reaches two sockets, abusive
text gives 422 without persistence/broadcast, and a sixth attempt within ten
seconds gives 429. Compare run-rate/top-scorer answers with persisted facts, test
unsupported questions and instruction injection, and inspect source=ai commentary
against each ball. With unavailable provider, verify safe 503 and labelled
fallback while balls continue. Restore configuration privately; check recovery.
Stop both terminals and use the PHASE-04 process/port inspection commands.

## Security, cleanup and limitations

Parameterized SQL, server-derived fan identity, strict request/provider schemas,
bounded response bytes/concurrency and safe error envelopes were reviewed in the
changed implementation. Test keys/model names are inert controlled-transport
fixtures; no real key is required or committed. Generated files, local .env,
verification outputs and dependency/build directories remain ignored.

Final process inspection found no matching application Node processes and no
listeners on 3000/3100/4000/4100. Docker PostgreSQL/Redis remain healthy and data
volumes were preserved. Free C/D/E: 5.50 / 43.78 / 80.01 GiB. Load harness IPC exit
is verified; real Linux signal behavior and deployment are not claimed.

G2 is deferred because three-highlight selection/coverage needs additional work
beyond mandatory M5/M6. No frontend/accessibility, PHASE-06 hosted CI, deployed
capacity or real-provider correctness claim. AI selects only available sentences;
unknown statistics are unavailable, top-scorer ties use UUID order, and semantic
relevance depends on the model. Backlog/history retention, provider quota/coverage
monitoring, permanent-failure triage and production cost/capacity remain open.
Retries are bounded per call with capped durable backoff, not a circuit breaker.
Chat retries are not idempotent after a lost response. Supplemental history is
bounded and ball since does not replay old chat; follow the documented merge flow.

## Final hygiene and human Git commands

The 129-file redacted scan found no exposed tokens/private keys, candidate generated
artifacts or files above 1 MiB. Only unchanged, explicitly local-only database
placeholders in .env.example matched local configuration. Internal file/anchor
links and git diff --check passed. Ignore checks confirmed real .env, generated
Prisma, build and verification outputs are excluded. Repository-wide
`pnpm format:check` passed.

Candidate inventory: 23 modified tracked files and 7 untracked files,
no deletions or renames. Git index is empty; main remains at d185c8a.
Only after human review, use this complete explicit list from Windows CMD:

```bat
cd /d D:\KrikPulse
git add -- ".env.example"
git add -- "ARCHITECTURE.md"
git add -- "README.md"
git add -- "apps/api/package.json"
git add -- "apps/api/src/app.ts"
git add -- "apps/api/src/realtime.ts"
git add -- "apps/api/src/server.ts"
git add -- "apps/api/src/social.ts"
git add -- "apps/worker/package.json"
git add -- "apps/worker/src/commentary.ts"
git add -- "apps/worker/src/index.ts"
git add -- "docs/ai-architecture.md"
git add -- "docs/ai-usage-log.md"
git add -- "docs/api-contract.md"
git add -- "docs/data-model.md"
git add -- "docs/implementation-roadmap.md"
git add -- "docs/phase-06-report.md"
git add -- "docs/requirements.md"
git add -- "docs/websocket-protocol.md"
git add -- "packages/ai/package.json"
git add -- "packages/ai/src/index.ts"
git add -- "packages/config/src/index.ts"
git add -- "packages/contracts/src/index.ts"
git add -- "packages/contracts/src/social.ts"
git add -- "packages/database/prisma/migrations/202612270001_social_ai/migration.sql"
git add -- "packages/database/prisma/schema.prisma"
git add -- "packages/database/src/index.ts"
git add -- "packages/database/src/social.ts"
git add -- "pnpm-lock.yaml"
git add -- "tests/integration/social.test.ts"
git diff --cached --check
git diff --cached --stat
```

Recommended commit message:
`feat(ai): add moderated live chat and grounded match commentary and Q&A`

No staging, commit or push was performed. Awaiting human approval.


## Human verification — REVIEW-06

Date: 2026-12-27

Environment: Windows CMD, isolated PostgreSQL test database, local Redis, native WebSocket clients and real Gemini 3.1 Flash Lite provider.

### Verified results

- API health returned HTTP 200 with `{"status":"ok"}`.
- Existing fan authentication succeeded.
- Normal cricket chat returned HTTP 201.
- Abusive chat returned HTTP 422 with CHAT_REJECTED.
- Grounded match Q&A correctly reported innings 1, 14/0 after 1.0 overs and run rate 14, matching the persisted match snapshot.
- Unsupported stadium attendance question returned an explicit unavailable-information response.
- Two connected WebSocket clients received identical accepted chat events, including message ID, content and timestamp.
- Controlled commentary worker test generated five persisted commentary records: two AI and three explicitly labelled fallback.
- AI commentary for ball sequences 1 and 4 matched all 18 sampled factual fields from the persisted delivery events.
- WebSocket output confirmed delivery of a fallback commentary event alongside live ball events.
- Simulator advanced from sequence 513 to 530 during commentary processing. Maximum measured consecutive recordedAt interval was 2.179 seconds.
- Git confirmed that .env is ignored and is not currently tracked.

### Known limitations

- Free-tier Gemini quota cannot sustain continuous per-ball AI generation at the current simulator cadence.
- Three of five sampled commentary records used fallback. Exact failure causes were not established.
- Historical commentary backlog was processed before current deliveries.
- Genuine AI commentary was verified through REST; its WebSocket delivery was not explicitly captured in the supplied human evidence.
- Human realtime chat testing used two clients on one API instance.
- Current .env protection does not establish that the entire Git history is free of secrets.
- Full continuous M6 compliance remains unresolved.

### Decision

GO for committing the PHASE-06 implementation and proceeding to PHASE-07 frontend development. Carry production AI quota management and remaining deployment verification into PHASE-08.

No additional Codex execution was required for these human verification steps.
