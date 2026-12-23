# AI usage log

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

## CODEX-01A - 2026-12-21

Codex audited the existing foundation, wrote the repository engineering policy, preserved Next CLI guidance, compared installed dependencies with manifests and the lockfile, checked advisories and file exclusions, tightened configuration and added regression tests. See the foundation report for results, limits and remaining work. Human source review remains pending.

## CODEX-01B - 2026-12-21

Codex translated the participant-supplied official statement into traceability, contract, architecture, testing, roadmap and submission documents. Design assumptions remain subject to review. The earlier foundation report records historical checks and its file inventory predates these additions. No business code, schema, dependencies, benchmarks or submission actions were involved. Human review and declaration remain pending.

## GIT-01 and GIT-01A - 2026-12-21

Codex reviewed the proposed commit, reproduced a Windows development startup stall under Turbo, switched two development scripts to Node watch mode with the existing tsx loader, verified combined startup twice and tested reload and automated terminal cleanup. Codex also removed machine-specific paths from the historical report and documented diagnostics. The precise watcher internals and human console behavior remain unconfirmed. Human review remains pending.

## GIT-01B - 2026-12-21

Codex updated the repository link, project title, landing page copy and metadata, and revised the README setup and troubleshooting steps for PowerShell and Linux/macOS. The review compared the documented commands with workspace scripts and configuration. No dependency installation, application build or feature implementation was performed. Human review remains pending.

## CODEX-02 - 2026-12-23

Codex implemented the User schema/migration, PostgreSQL client lifecycle, shared
auth contracts, bcrypt hashing, JWT verification, database-backed RBAC, explicit
admin provisioning, Redis rate limiting and in-memory frontend authentication.
It added real PostgreSQL/Redis tests, isolated test migration tooling, CI services
and documentation while preserving the four pre-existing modified files.
Scoped Prisma dependency overrides address advisories discovered by actual audits;
see [the phase report](codex-02-report.md) for measured outcomes and limitations.
Browser integration failed before page access; no browser or human review is claimed.
No runtime AI provider, simulator, WebSocket, prediction or chat was implemented.
No Git staging, commit or push was performed. Human review remains **pending**.

## REVIEW-02A - 2026-12-23

The user confirmed human review of the CODEX-02 report and authentication
documentation. Codex reviewed the complete working tree and auth boundaries,
checked ignores and scoped dependency overrides, and confirmed the existing
isolated database/migration and Redis with read-only checks. It prepared Windows
CMD launch, shutdown and restoration instructions using child-process settings;
the saved environment and data were unchanged. See [review preparation](review-02a.md).
Only review documentation changed. No full test rerun, build, installation,
staging, commit, push or CODEX-03 work occurred. Human browser acceptance and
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
approval; CODEX-03 has not started.
