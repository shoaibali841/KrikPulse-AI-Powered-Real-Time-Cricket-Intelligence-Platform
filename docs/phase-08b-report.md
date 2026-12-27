# PHASE-08B — Live fallback and production cadence hotfix

Status: implemented; human deployment and hosted acceptance pending. OpenAI Codex
assisted implementation and focused verification. No automatic commit, push or
deployment; no production SQL, secret-file reads or existing database changes.

## Evidence and root causes

Human production evidence: Railway API/worker/Redis, Supabase and Vercel are
operational. Recorded ball intervals were 3.153, 3.365, 2.863, 3.749, 3.743, 3.354,
3.156 and 3.376 seconds against a <=3-second requirement. Ball sequence 1373 versus
commentary 1005 gives lag 368; 436 AI and 563 fallback records were reported.
Fallback processing took 4–6 seconds per record. These are supplied observations,
not measurements made by this hotfix.

Confirmed code mechanisms:

- `processCommentaryBatch` awaited the provider before persisting fallback. With
  concurrency 1, a 3-second provider timeout, database work and the subsequent
  1-second poll sleep, initial commentary was serialized behind slow AI. Reported
  4–6-second service time cannot keep up with one delivery every 2 seconds.
- `claimCommentary` sorted oldest next-attempt time first. Old fallback retries
  remain eligible until AI succeeds and therefore compete with live deliveries.
- The provider previously retried 429 like a transient failure and retained no
  quota cooldown between calls. AI_RETRIES=0 avoided immediate retries but did
  not prevent the next durable job from calling an exhausted provider.
- `advanceMatch` checks PostgreSQL time under its match lock, then reads/updates
  innings, cycle, over, ball and prediction state. The next due time is the current
  recordedAt plus SIM_INTERVAL_MS; the worker also sleeps SIM_POLL_MS after each
  attempt. A 2000 ms setting is not a 2000 ms end-to-end latency guarantee.
  The observed excess above 2 seconds is 0.863–1.749 seconds, but this evidence
  cannot divide it among remote round trips, lock waits, polling or host load.

## Changes

- A separate fallback loop selects a bounded batch of newest missing commentary
  from committed PostgreSQL balls. It derives delivery/score text with the existing
  `deliveryFacts`, labels it `fallback`, and needs no provider result or AI lease.
- Within each match, a transaction takes the match lock with SKIP LOCKED, rechecks
  missing records, inserts commentary in bulk and atomically writes consecutive
  MatchUpdate records. Competing publishers are idempotent. Existing commentary
  is never overwritten by this path. AI leases, attempts and retry times are not
  changed by fallback publication. Lock contention is retried on a later poll.
- When explicitly enabled, AI enrichment remains asynchronous and newest-delivery-first among eligible work.
  Existing atomic claims, lease tokens, stale-worker fencing and fallback-to-AI
  upgrades remain. Historical records remain intact; older enrichment can be
  deferred under sustained live demand. This deliberately prioritizes freshness,
  not guaranteed eventual AI coverage of every historical delivery.
- A provider instance enters configurable cooldown after HTTP 429, without an
  immediate retry. Calls during cooldown fail closed without a provider request.
  This also preserves moderation's refusal to accept unmoderated chat. Cooldown
  does not treat malformed responses, network failures or fallback as AI success.
- Scoring/scheduling source is unchanged. First trial a validated configuration
  reduction to 1000 ms interval and 100 ms polling. Due checks still use database
  time and a single match lock, with one delivery per advancement and no catch-up
  burst. This trial is not proof that all hosted intervals will meet the limit.

Changed files:

- `packages/database/src/social.ts`: independent fallback publication and AI priority.
- `apps/worker/src/commentary.ts`: separate fallback and enrichment loops.
- `packages/ai/src/index.ts`: process-local quota cooldown.
- `apps/api/src/social.ts`, `apps/api/src/server.ts`, `apps/worker/src/index.ts`:
  labelled Ask AI fallback and sanitized provider diagnostics (Task C).
- `packages/config/src/index.ts`, `.env.example`: bounded new settings.
- `tests/integration/social.test.ts`: live/backlog publication, concurrency,
  leases and delayed-provider regressions.
- `tests/integration/cricket.test.ts`: explicit isolated environment avoids dotenv.
- `tests/contract/ai-quota.test.ts`: cooldown, fail-closed and configuration tests.
- `docs/api-contract.md`, `docs/ai-usage-log.md` and this report: evidence and operational instructions.

No dependencies, migrations, frontend changes or HTTP/WS contract changes. Clients
may receive a labelled fallback followed by an AI update for the same ball, using
the existing commentary update contract and durable supplemental cursor.

## Exact Railway settings

Human changes only; retain existing private URLs, TLS/CA setup, model/key, origins
and start commands from PHASE-08A. Do not print or replace secrets.

On **both API and worker**, keep simulator configuration consistent:

```text
SIM_INTERVAL_MS=1000
SIM_POLL_MS=100
AI_QUOTA_COOLDOWN_MS=86400000
AI_CONCURRENCY=1
AI_TIMEOUT_MS=3000
AI_RETRIES=0
```

On **worker only**:

```text
DATABASE_POOL_MAX=3
COMMENTARY_FALLBACK_BATCH=20
COMMENTARY_FALLBACK_POLL_MS=250
COMMENTARY_POLL_MS=60000
COMMENTARY_LEASE_MS=15000
COMMENTARY_RETRY_MAX_MS=3600000
COMMENTARY_AI_ENABLED=false
```

Pool 3 allows simulator, fallback and enrichment database work to use distinct
connections when available; it is a ceiling, not reserved capacity or a throughput
claim. Keep one worker replica for the free-tier trial. Fallback batch/poll defaults
are 20/250 ms; the 60-second enrichment poll is a deployment override to reduce
provider demand now that fallback is independent. The one-hour retry cap reduces
historical retry pressure. Existing transactions and timeout bounds remain.

Task C supersedes the initial background-AI trial: keep COMMENTARY_AI_ENABLED=false
(also the new default), so fallback continues while background provider requests
and enrichment claims stop. The poll/retry settings apply only if later enabled.
This reserves this application's provider demand for interactive requests; it is
not a distributed priority scheduler when commentary AI is explicitly re-enabled.

The human previously observed Gemini 3.1 Flash Lite quotas of 15 RPM/500 RPD. These
are not newly verified account limits. One request per minute could still consume
1440 per day, exceeding that daily limit before moderation/Q&A. Thus these settings
reduce pressure but do not constitute a shared daily quota budget. After 429,
the conservative 24-hour cooldown can also suppress a shorter minute-limit outage
for longer than necessary. It is per provider instance, resets on restart, and
is not coordinated between API/worker/replicas. Avoid restarting to evade cooldown.
No paid tier, billing changes, quota bypass or claim of complete AI coverage.

## Deployment and human acceptance

1. Review this patch and preserve current deployment IDs/environment values for
   rollback. Human-controlled commit/push and hosted CI precede deployment.
2. Build API and worker from repository root with the existing pinned toolchain:

   ```sh
   pnpm exec turbo run build --filter=@krikpulse/api... --filter=@krikpulse/worker...
   ```

3. Apply the settings above, deploy API and replace the worker with one new replica.
   Use the existing CA-provisioning start commands, ending in
   `node apps/api/dist/server.js` and `node apps/worker/dist/index.js` respectively.
   No seed, schema migration, reset or SQL repair is needed. Historical records
   will be retained; missing fallback is filled asynchronously.
4. Measure persisted recordedAt intervals over normal play and innings/cycle
   boundaries. Require <=3 seconds, contiguous sequences and no duplicates. Also
   measure received WS latency separately. Configuration-only remediation remains
   provisional until these hosted observations pass.
5. Compare current ball and newest commentary sequences; verify recent fallback
   remains available while AI is slow/exhausted. Check truthful source labels,
   durable reconnect replay. Later AI upgrades require explicit re-enablement with
   verified free quota; existing AI records remain intact while enrichment is off.
   Historical enrichment lag is distinct from missing live fallback lag.
6. Verify moderation rejects/unavailable responses persist no chat during quota
   outage; inspect only sanitized logs. Watch database connections, lock contention,
   worker memory, free credits and provider request counts without deliberate
   production quota exhaustion or load testing.

Rollback: human-stop/replace the new worker, redeploy the previous API/worker
artifacts, and restore captured variables (not assumed values). The supplied prior
cadence values were SIM_INTERVAL_MS=2000 and SIM_POLL_MS=250. Remove the new
hotfix variables (quota/fallback settings, model overrides and commentary switch)
if returning fully to old configuration; restore prior enrichment
poll/retry cap and pool size. No schema rollback or historical deletion is needed.
New fallback rows and MatchUpdate events remain valid for the old contract. Old
queue starvation and cadence problems will return; rollback is not acceptance.

## Task C — Ask AI availability and interactive priority

The reported generic unavailable message is not enough to distinguish provider
quota, timeout, invalid model/key, response validation or local concurrency. The
previous handler mapped all provider failures to 503. Top-scorer data is already
computed in `matchFacts` from persisted current-cycle bat runs joined to players;
no production data repair or new statistics store is needed. The exact hosted
failure remains unconfirmed; no private configuration or provider account was read.

API and worker now log `ai.request.unavailable` with only a bounded reason:

| Reason           | Meaning / human action                                                                                                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| configuration    | Missing key/effective model or HTTP 400/401/403/404. Privately check the configured project, model ID, model availability and permissions; a 400 can also mean request incompatibility. |
| quota            | Provider returned HTTP 429. Inspect active project/model RPM, TPM and RPD; do not enable billing or manufacture extra keys/projects to evade limits.                                    |
| cooldown         | No request sent: this process is in its configured 429 cooldown.                                                                                                                        |
| timeout          | Transport deadline/abort. Check hosted latency before adjusting the bounded AI_TIMEOUT_MS; the default remains 3000.                                                                    |
| busy             | This process has reached AI_CONCURRENCY; no request sent.                                                                                                                               |
| provider         | Network/other provider failure, including exhausted 5xx retries.                                                                                                                        |
| invalid_response | Invalid, oversized, incomplete or ungrounded structured response. Never render it as an answer.                                                                                         |

No raw exception, prompt, question, credentials, response body or connection URL
is logged. Review these sanitized categories after human deployment to distinguish
the observed production failure. Diagnostics are categories, not proof of an exact
provider-side root cause. Redis/database failures still follow their existing paths.

Supported Ask questions have deterministic fallback after a provider failure:
top/highest scorer, current score, run rate, target and match result. Matching uses
a small whole-question allowlist, not keyword search, and only uses the current
match's persisted facts. Other-match, extra-instruction and unsupported statistical
questions cannot trigger this fallback. Missing supported facts explicitly say
the information is unavailable. Existing provider refusal text is unchanged;
unsupported questions during provider failure retain 503 AI_UNAVAILABLE rather
than being answered with an unrelated fact.

The response remains exactly `{answer: string}` (maximum 1000 characters), with
`AI-selected answer: ` for successful provider-selected facts and
`Grounded fallback (not AI): ` for deterministic fallback. The existing frontend
renders this text without modification. There is no new source field or changed
route, request shape, fan authentication, authorization or rate-limit policy.
Recognized questions can now return 200 fallback where they previously returned
503; callers still receive the existing answer shape. Moderation has no fallback:
provider outage/cooldown still returns 503 and persists no chat.

### Model configuration and free-tier investigation

Optional private server settings, empty by default:

```text
GEMINI_INTERACTIVE_MODEL=
GEMINI_COMMENTARY_MODEL=
```

Each empty value uses the existing GEMINI_MODEL. Ask and moderation select the
interactive override; commentary selects the commentary override. Configure the
interactive override on API and commentary override on worker only if needed.
These are model IDs, not API keys. No automatic model switching on quota errors.
Keep the already working model until account-specific checks justify a change.

Google's [rate-limit documentation](https://ai.google.dev/gemini-api/docs/rate-limits)
states that quotas apply per project, not per API key, and vary by model. Its
[pricing page](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.1-flash-lite)
lists free input/output for standard Gemini 3.1 Flash-Lite; the
[2.5 Flash-Lite entry](https://ai.google.dev/gemini-api/docs/pricing#gemini-2.5-flash-lite)
also lists a free tier. These are candidates for human evaluation, not verified
entitlements for this account. Public pricing cannot establish spare quota,
independent budget or model availability in the user's project.

Before changing a model or enabling background AI, verify its exact ID, free-tier
eligibility, remaining RPM/TPM/RPD and structured-output support in the existing
project's AI Studio dashboard. Do not enable billing. Keep background AI disabled
if those facts cannot be established. No separate model or free allocation was
invented, and separate models do not guarantee independent account-wide limits.

Human Task C acceptance: verify logged reason categories, sign in as a fan, ask
"Who is the top scorer?", compare the named player/runs to persisted current-cycle
facts, confirm the visible answer label, and test missing/unsupported facts and
moderation outage behavior in an isolated environment. Do not deliberately exhaust
production quota. Enrichment off means new commentary is labelled fallback, not
AI coverage. API and worker restart reset their process-local cooldowns, so this
is still not a durable shared budget or guaranteed interactive availability.

## Verification and limitations

- Focused suites: **122/122 passed in six files**, one run, 35.54 seconds. Includes
  social/cricket integration, cricket/config/deployment contracts and quota tests.
  Real disposable local PostgreSQL used the existing migrations; existing local
  Redis used only test-owned keys. No live Gemini requests or production access.
- Backend build: **8/8 tasks passed**, three cached. Relevant typecheck:
  **14/14 tasks passed**, nine cached (including dependency builds). No frontend
  build or broad load/regression rerun was necessary.
- Task C incremental verification: **68/68 tests passed in four suites**, 8.75
  seconds, covering social integration, config/deployment contracts and AI quota
  tests. Real disposable PostgreSQL, test-owned Redis keys and controlled provider
  transports only. The earlier 122-test result remains historical A/B evidence;
  unchanged cricket suites were not rerun for Task C. Backend build again passed
  **8/8** (three cached); typecheck passed **14/14** (nine cached).
- Targeted ESLint and formatting checks passed. Both `git diff --check` and
  `git diff --cached --check` passed; nothing is staged. A focused candidate scan
  found no private-key/provider-token patterns, unexpected generated/environment
  files or large artifacts. No actual secret file was read; this limited pattern
  scan is not a guarantee of detecting every possible secret.
- Automatic approval rejected an initial plan to read stored Docker database
  credentials. That action did not execute. Tests instead used a disposable
  localhost-only PostgreSQL container with a newly generated process-only password.
  The owned container was stopped/removed; existing databases were untouched.

Fallback is independent of AI latency, not independent of PostgreSQL capacity.
Missing-record selection and newest-first claims may scan/sort more historical
rows as storage grows; the batch bounds writes, not total query scan work. No
retention/index redesign or production performance claim is made. Persistent data,
free hosting budgets and incomplete sustainable AI coverage remain limitations.

**GO for human hotfix review and controlled deployment trial. NO-GO for claiming
hosted cadence/freshness acceptance until the measurements above pass.**
