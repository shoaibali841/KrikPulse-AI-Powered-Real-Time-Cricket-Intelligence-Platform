# AI usage log

## PHASE-08B production commentary hotfix

Task C follow-up: Codex added labelled deterministic Ask fallback for supported
current-match statistics, optional interactive/commentary model IDs, sanitized
provider failure categories and background AI disabled by default to reserve
quota for interactive requests. Moderation remains fail-closed; fan auth and the
{answer} response shape remain. Public Google documentation was checked; actual
project/model free limits and the specific production failure remain unverified.
Incremental focused tests passed 68/68 in four suites; backend build 8/8 and
typecheck 14/14 passed. No live provider calls, secret files, billing or deployment.

OpenAI Codex traced provider-before-fallback processing, oldest-first retry
contention and absent cross-call quota cooldown. Added independent durable grounded
fallback publication, newest-first AI claims and process-local HTTP 429 cooldown;
preserved lease fencing, truthful labels and fail-closed moderation. Recommended
a configuration-only simulator cadence trial; scoring/transaction code unchanged.
No dependencies, migrations, frontend redesign or production writes.

Focused verification passed 122/122 tests across six suites using disposable local
PostgreSQL and test-owned local Redis keys; no live provider calls. Backend build
passed 8/8 tasks and typecheck 14/14, with cache details in the
[PHASE-08B report](phase-08b-report.md). Automatic review rejected stored credential
extraction before execution; isolated tests instead used a generated process-only
password. The temporary test container was removed. Hosted evidence is supplied
by the human; hosted remediation and sustained quota/latency acceptance are not
claimed. No automatic stage, commit, push or deploy.

## PHASE-08A deployment compatibility - 2026-12-27

OpenAI Codex implemented a default-off, authenticated Railway private Redis
exception in shared configuration, a validated PORT fallback and rejection of
ambiguous PostgreSQL sslmode parameters. Codex updated Turbo's public build-time
environment allowlist and documented portable CA provisioning, service settings
and existing demo/admin commands. No dependencies, migrations or domain features
were added. Production secrets and actual environment files were not read.

Targeted configuration/authentication/deployment tests passed 62/62. Relevant
production builds passed 9/9 tasks; typechecking passed 15/15 tasks, including six
cached dependency builds. No database, Redis, live Gemini, integration or load
checks were run. Prior CI/migration success is user-supplied historical evidence.
See the [PHASE-08A report](phase-08a-report.md) for final checks and human deployment
steps. Hosted behavior, proxy identity, sustainable AI quota and zero-cost
continuous uptime remain unverified. No production mutation, staging, commit or push.

## PHASE-07 frontend implementation - 2026-12-27

OpenAI Codex implemented the responsive match centre using existing APIs/contracts:
score/feed, replay/reconnect, predictions/standings, moderated chat, labelled
commentary and Ask AI. Existing account flows and in-memory tokens remain. No
backend changes, dependencies, migrations, live Gemini calls or PHASE-08 work.

New frontend tests passed 22/22. Full regression passed 189/190; the one stale
configuration-default assertion was updated and its 16-case suite passed. Workspace
lint, 15 typecheck tasks and 9 build tasks passed; a final web build validated the
expanded public development environment allowlist. HTTP smoke returned 200 for
home/login/signup and isolated API health/matches. Created processes were stopped.
Browser setup failed, so no screenshot, viewport, keyboard or screen-reader result
is claimed. See [the report](phase-07-report.md) for exact evidence and manual steps.

The brief reports prior CI workflow #7 passed. REVIEW-06 real-provider human evidence
is preserved; sustainable AI quota and full continuous M6 remain unresolved. New
fixtures are test-only. No database reset, secret edit, staging, commit or push.
GO for human REVIEW-07; deployment and browser acceptance remain pending.

## PHASE-06 implementation - 2026-12-27

OpenAI Codex implemented backend M5/M6: shared-rate-limited moderated chat,
Gemini fact selection with deterministic rendering, grounded Q&A and asynchronous
durable commentary with labelled fallback/recovery. No new external library or
PHASE-07 UI; G2 deferred to prioritize mandatory functionality. PostgreSQL/Redis
were real; AI responses were controlled test doubles only. No live key/model was
configured and no real-provider success is claimed.

Focused tests passed 10/10 and regression passed 168/168 (all previous 158 retained).
Typechecks (15 tasks), builds (9), lint and Prisma validation passed. The modified
transport justified one new 50-client/two-API load check: all 1,450 deliveries,
maximum recordedAt latency 183 ms, zero loss/duplicates/order errors. Isolated
migration preceded normal migration; existing-record fingerprints matched. Tests
cleaned only owned isolated fixtures. See [the report](phase-06-report.md) for
transient failures, exact evidence, configuration, security checks and limitations.

The human brief reports PHASE-01-05 committed/pushed, hosted CI passed and PHASE-05
human acceptance passed. PHASE-06 human/provider review remains pending. The
implementation uses AI-selected verified sentences rather than unrestricted prose;
labelled fallback is never counted as AI coverage. No credentials, database resets,
shared Redis flushes, staging, commits or pushes were introduced. Recommendation:
GO for human backend review; real provider and deployment acceptance remain open.

## PHASE-05 implementation — 2026-12-26

OpenAI Codex implemented persistent M4 fan predictions, shared transactional locking,
automatic idempotent awards/voids and public latest-cycle leaderboard aggregation.
The existing ball protocol supplies the documented leaderboard REST refresh trigger;
no new frontend UI, WebSocket frame, dependency or PHASE-06 feature was introduced.
The approved brief's symmetric adjacent scoring is explicit; partial overs are
voided, and delayed requests resolve against the active cycle without a cycle token.

Real PostgreSQL targeted tests passed 13/13. The final regression passed 158/158,
including all previous 145 cases. Initial failures exposed fixture assumptions
about immediately due ticks; only owned fixture timing was made deterministic,
and the affected 18-case cricket suite passed before the final regression.
The additive migration was tested in the existing isolated database first. Prior
PHASE-04 load evidence was not rerun. See [the phase report](phase-05-report.md)
for final engineering results, data preservation and limitations. This is AI-assisted
implementation and automated evidence; human PHASE-05 acceptance is still pending.

Final lint, typecheck (14 tasks), build (9 tasks), schema validation, formatting,
whitespace and redacted secret/artifact/link checks passed. The normal development
database migration followed isolated tests, and existing-record fingerprints
matched before/after. No dependencies were installed or Git files staged/committed/
pushed. Recommendation: GO for human review, with documented rule interpretations
and frontend/deployment limitations.

## GIT-04 human transport acceptance and pre-commit preparation

The human confirmed API startup on 4000, both Redis clients ready, isolated worker
startup, contiguous simulator sequences 352–376 with maximum recordedAt interval
2.137 seconds, HTTP 200 responses and actual persisted native WebSocket events.
Sequence 383 ended an innings at 161/6 after 20 overs; 384 began the next at 4/0
after 0.1 overs. After a previous connection reached 414, an intentional reconnect
from since=385 returned all 41 sequences 386–426 with no observed gaps, duplicates
or ordering errors; every reconnect assertion passed.

OpenAI Codex recorded this supplied human evidence and updated report/traceability.
Only lightweight Git inventory, redacted secret/artifact/link scan, documentation
formatting, whitespace and process-cleanup checks were performed. Prior successful
automated tests, builds and load evidence were reused. No human accessibility,
invalid-upgrade rejection, deployment or hosted CI result is claimed. No runtime
source, data or environment secrets were changed; no staging, commit, push or
PHASE-05 work occurred. Recommendation: GO for commit, awaiting human approval.

## PHASE-04 implementation and verification — 2026-12-26

OpenAI Codex implemented the authorized native WebSocket and Redis backend after
Docker recovery, preserving the prior phases. Work includes Ball publication
tracking with an additive migration, leased retries, shared ordered replay,
resource limits, dedicated Redis clients and failure recovery. Real PostgreSQL,
Redis and native clients were used. No AI runtime/provider features were added.

The full suite passed 145 tests (126 existing plus 19 realtime cases). The final
60.014-second load run used 50 clients across two independent API processes and
delivered all 1,450 frames from 29 committed balls, with no gaps, duplicates,
ordering errors or unexpected disconnects. Maximum recordedAt latency was 149 ms;
recordedAt is not an exact commit timestamp. Reconnect and API restart recovered
the complete suffix. Real test-owned Redis disconnect/blackhole recovery passed.
See [the final report](phase-04-report.md) and [captured evidence](evidence/phase-04-load.json).

Normal database migration followed isolated validation; before/after fingerprints
confirmed existing cricket records were preserved. Environment secrets, Git index,
history and unrelated processes/data were not changed. Only owned fixtures were
cleaned up. An approval-review usage limit interrupted final inspection; following
the user's continuation request, the remaining checks resumed normally.

This is AI-assisted implementation and automated local verification, not human
acceptance. PHASE-04 hosted CI, keyboard accessibility and Linux signal/deployment
verification remain outstanding. CI-03 success remains supplied human-confirmed
screenshot evidence, not an independently fetched workflow. No stage/commit/push
or next-phase work was performed. The historical preflight entry below records
the earlier blocker; its status is superseded by the completed phase report.

## PHASE-04 preflight — 2026-12-24

Codex read the repository policy and the authorized real-time/Redis brief, confirmed
clean main at a9e45df and inspected the initial runtime/schema boundaries. The user
confirms CI-03 for a9e45df passed with screenshot evidence; this is supplied human
evidence, not an independently fetched workflow result. Prior phase evidence is
preserved.

Infrastructure preflight failed: Docker's Linux engine returned HTTP 500 for both
container listing and server version; PostgreSQL/Redis ports 5433/6380 were not
reachable. Migration status failed with a Prisma schema-engine error. C/D/E free
space was 13.41/43.89/80.68 GiB. See [the preflight report](phase-04-report.md).
No WebSocket implementation, installation, migration, data write or service restart
was attempted. Only this log and the preflight report changed. No tests, load
measurements or PHASE-04 success are claimed. No staging, commit, push or history
change occurred. Implementation awaits infrastructure recovery.

## Phase naming standardization and REVIEW-03C — 2026-12-23

Codex renamed development milestone identifiers to PHASE-XX, including future
phases, and renamed the phase-02 and phase-03 reports. Tool attribution and the
historical human/automated evidence remain intact; this is AI-assisted work.
The user reported REVIEW-03C frontend regression checks: existing test-account
login, correct identity, signed-in navigation, logout and re-login succeeded;
browser refresh cleared the session as designed. No authentication regression
was observed in those behaviors. Keyboard accessibility and other unperformed
checks are not claimed.

This pass changes documentation and naming policy only. Runtime/source/config,
database data, environment secrets and existing implementation changes are
preserved. No builds or application tests are rerun. Link/anchor checks, formatting,
Git whitespace, secret/artifact scans and runtime-file byte comparisons validate
the rename. See [naming report](phase-naming-report.md) for the fresh staging
inventory, retained historical references and exact results. No staging, commit,
push or history rewrite occurred; human approval remains pending.

## 2026-12-21 - Codex-assisted Phase 1 foundation

- Tool: Codex in the user's local workspace.
- Input: user-supplied KrikPulse foundation brief and empty cloned repository.
- Assistance: dependency compatibility research, scaffolding, API/worker lifecycle,
  responsive landing page, configuration, tests, Compose, CI and project documentation.
- Constraints: Phase 1 only; no automatic commit/push, no live match simulation,
  no authentication, AI calls, chat, prediction logic or WebSocket replay.
- Dependency information: npm registry metadata and official Next.js/Prisma docs;
  installed versions and lockfile are authoritative.
- Verification: see foundation-report.md for actual commands, results and limitations.
- Human review: **pending**. Review generated code, security boundaries, proposed
  architecture and requirement mapping before merging.
- This log records AI-assisted development. It does not claim that KrikPulse has
  integrated a runtime AI provider.

Recovery resumed after the storage interruption. Codex checked disk paths, repaired lint and validation failures, and ran local tests, build, Compose and HTTP checks. Visual review and human review remain pending.

## PHASE-01A - 2026-12-21

Codex audited the existing foundation, wrote the repository engineering policy, preserved Next CLI guidance, compared installed dependencies with manifests and the lockfile, checked advisories and file exclusions, tightened configuration and added regression tests. See the foundation report for results, limits and remaining work. Human source review remains pending.

## PHASE-01B - 2026-12-21

Codex translated the participant-supplied official statement into traceability, contract, architecture, testing, roadmap and submission documents. Design assumptions remain subject to review. The earlier foundation report records historical checks and its file inventory predates these additions. No business code, schema, dependencies, benchmarks or submission actions were involved. Human review and declaration remain pending.

## GIT-01 and GIT-01A - 2026-12-21

Codex reviewed the proposed commit, reproduced a Windows development startup stall under Turbo, switched two development scripts to Node watch mode with the existing tsx loader, verified combined startup twice and tested reload and automated terminal cleanup. Codex also removed machine-specific paths from the historical report and documented diagnostics. The precise watcher internals and human console behavior remain unconfirmed. Human review remains pending.

## GIT-01B - 2026-12-21

Codex updated the repository link, project title, landing page copy and metadata, and revised the README setup and troubleshooting steps for PowerShell and Linux/macOS. The review compared the documented commands with workspace scripts and configuration. No dependency installation, application build or feature implementation was performed. Human review remains pending.

## PHASE-02 - 2026-12-23

Codex implemented the User schema/migration, PostgreSQL client lifecycle, shared
auth contracts, bcrypt hashing, JWT verification, database-backed RBAC, explicit
admin provisioning, Redis rate limiting and in-memory frontend authentication.
It added real PostgreSQL/Redis tests, isolated test migration tooling, CI services
and documentation while preserving the four pre-existing modified files.
Scoped Prisma dependency overrides address advisories discovered by actual audits;
see [the phase report](phase-02-report.md) for measured outcomes and limitations.
Browser integration failed before page access; no browser or human review is claimed.
No runtime AI provider, simulator, WebSocket, prediction or chat was implemented.
No Git staging, commit or push was performed. Human review remains **pending**.

## REVIEW-02A - 2026-12-23

The user confirmed human review of the PHASE-02 report and authentication
documentation. Codex reviewed the complete working tree and auth boundaries,
checked ignores and scoped dependency overrides, and confirmed the existing
isolated database/migration and Redis with read-only checks. It prepared Windows
CMD launch, shutdown and restoration instructions using child-process settings;
the saved environment and data were unchanged. See [review preparation](review-02a.md).
Only review documentation changed. No full test rerun, build, installation,
staging, commit, push or PHASE-03 work occurred. Human browser acceptance and
deployment checks remain pending; the reported document review is not recorded
as a broader source-security signoff.

## GIT-02 - 2026-12-23

The user reported completed human manual verification of frontend/backend startup,
dummy registration, login/logout, incorrect-password and duplicate-email rejection,
invalid-email and minimum-password validation, Password Show/Hide, session retention
on client navigation, session clearing on refresh, mobile responsiveness and no
unexpected browser console errors. Windows shutdown, closed ports 3100/4100 and
no remaining app processes identified by the supplied inspection were also confirmed.
Keyboard accessibility remains unverified.

Codex updated the phase report and M1 traceability from these supplied results,
checked the tracked/untracked commit inventory and secret/artifact exclusions, and
ran documentation formatting and Git whitespace checks. The four earlier branding
and documentation edits were preserved. This work did not repeat the implementation
audit, tests or builds and introduced no application features. Hosted CI, Linux
shutdown, trusted proxy configuration, Redis recovery, session persistence
improvements and bcrypt capacity testing remain open. No automatic staging,
commit, push, backdating or history modification occurred. Awaiting human commit
approval; PHASE-03 has not started.

## PHASE-03 — 2026-12-23

The user authorized persistent cricket scoring and simulation after the pushed
foundation/authentication baseline. User-supplied hosted CI results are foundation
`b6b99c8`: passed in 58 seconds; authentication `f98a214`: passed in 1 minute
27 seconds. These are prior-commit results, not a PHASE-03 workflow claim.

Codex implemented shared cricket contracts, a pure deterministic scoring engine,
additive Prisma models/migration, explicit idempotent fictional demo provisioning,
PostgreSQL-locked advancement, sequential worker scheduling and match REST routes
with existing admin middleware. It added deterministic and real PostgreSQL tests,
a repeatable two-worker cadence/restart harness and documentation/ADR-006. Existing
account/landing UI and all 67 prior tests were preserved. No external dependency
was added; the lockfile adds internal workspace edges only.

The first full regression run passed 126 tests. A 61.036-second isolated observation
committed 30 balls, with 2010/2071.828/2227 ms min/mean/max intervals, zero over
3000 ms and no missing/duplicate sequences. Restart continued 30 to 31, then 33.
Three worker shutdowns completed through controlled IPC; this is not proof of
Linux OS signal delivery. See [PHASE-03 report](phase-03-report.md) for final checks,
remaining limitations, process cleanup and manual instructions.

Final checks passed: 14 typecheck/dependency tasks, 9 production build tasks, lint,
Prisma generation/validation/migrations, both dependency audits and Compose health.
The root development runner served frontend/health/match reads and committed balls
against process-isolated test configuration. Its sandbox cleanup command failed;
later process inspection found the runner already gone, no matching applications
and no test-port listeners. Root-runner graceful shutdown is not claimed.

The application calls no runtime AI provider. Match UI, WebSockets, predictions,
chat and AI remain deferred. The required human review of PHASE-03 is pending.
No staging, commit, push, history rewrite, backdating, database reset or volume
deletion was performed. Existing saved environment configuration was preserved.

## GIT-03 — 2026-12-23

The user supplied manual acceptance evidence for frontend/API/health/demo access,
400 INVALID_CURSOR and 404 MATCH_NOT_FOUND, valid incremental CMD requests,
innings/cycle transitions and Comets' preserved six-run win. Earlier browser errors
were not reproduced; cause unknown. Observed sequences were 289 before stop,
stable 308 after stop with API available, restart snapshot 319, then contiguous
309–324 for since=308 without duplicates. No-ball 311 was correctly accounted;
observed post-restart gaps were below three seconds. The frontend initially
remained running, then the user confirmed stopping it. These are human-reported
results, not new automated benchmark measurements.

Codex audited all 36 modified/untracked candidate files, read the repository policy,
corrected stale architecture descriptions, and recorded M2 as locally verified
for the backend scope. A read-only transaction in the existing isolated database
verified 351 contiguous deliveries, replayed three innings across two cycles,
confirmed the preserved six-run result and inspected no-ball 311 and 309–324.
No database records were changed. Current process inspection found no API/web/worker
processes or 3100/4100 listeners; three idle test CMD windows and the nested-shell
launcher remain open. No graceful shutdown claim or process termination was made.

New checks cover secret/artifact/large-file/unsafe-operation scans, Git hygiene,
Compose health/configuration, storage, documentation formatting and diff whitespace.
The secret scan matched only the pre-existing local example database password in
`.env.example`; values were withheld. Historical 126 tests, 14 typecheck tasks,
9 builds and dependency audits remain historical and were not repeated. This pass
changed only README, ARCHITECTURE, requirements, the PHASE-03 report and this log;
local audit scripts remain ignored. No features, dependencies, Git operations or
PHASE-04 work were introduced. Awaiting human commit approval; hosted PHASE-03 CI,
keyboard verification and deployment concerns remain open.
