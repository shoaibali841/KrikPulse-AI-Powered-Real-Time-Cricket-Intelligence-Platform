# Phase naming standardization

Date: 2026-12-23. Branch: main; baseline HEAD f98a214. GO for human review and
approval of the naming update together with the preserved PHASE-03 implementation.
No Git operation that changes the index or history has been performed.

## Mapping and scope

The former tool-prefixed milestone convention is replaced by PHASE-XX, preserving
numbers and letter suffixes. All future milestones follow the same convention.
The replacement covered 88 existing text occurrences across 18 Markdown files:
78 uppercase milestone labels and 10 lowercase filename/link references. Numbers
01, 01A, 01B, 02, 03 and future 04–09 were present. Two filename renames are separate
from the text-reference count. AGENTS.md now records the naming rule.

| Old name                         | New name                         |
| -------------------------------- | -------------------------------- |
| CODEX-01 / CODEX-01A / CODEX-01B | PHASE-01 / PHASE-01A / PHASE-01B |
| CODEX-02 / CODEX-03              | PHASE-02 / PHASE-03              |
| CODEX-04 through CODEX-09        | PHASE-04 through PHASE-09        |

## Renamed files

| Old path                | New path                | Git handling                                                                |
| ----------------------- | ----------------------- | --------------------------------------------------------------------------- |
| docs/codex-02-report.md | docs/phase-02-report.md | Tracked old path deleted; new path added, eligible for Git rename detection |
| docs/codex-03-report.md | docs/phase-03-report.md | Old file was untracked; only the new path is staged                         |

No other matching project-owned filename was found. Historical foundation-report.md
and review/ADR filenames retain their existing tool-independent names.

## Files changed in this naming pass

- AGENTS.md
- ARCHITECTURE.md
- README.md
- docs/ai-usage-log.md
- docs/api-contract.md
- docs/authentication.md
- docs/cricket-rules.md
- docs/data-model.md
- docs/decisions/ADR-006.md
- docs/dependencies.md
- docs/foundation-report.md
- docs/implementation-roadmap.md
- docs/phase-02-report.md
- docs/phase-03-report.md
- docs/phase-naming-report.md
- docs/requirements.md
- docs/review-02a.md
- docs/submission-checklist.md
- docs/test-strategy.md
- docs/websocket-protocol.md

This list includes the two renamed reports and this new audit report. Existing
implementation changes remain present; source, tests, configuration, dependencies,
routes, tables, migration IDs, API contracts and environment variables are not
renamed or edited by this pass. Managed apps/web/AGENTS.md is untouched.

## Attribution and intentional retained references

The old identifiers appear only in this report's mapping/rename record and the
explicit deletion path in the staging commands. Those are necessary migration
instructions, not active milestone names. Genuine references to Codex as the AI
development tool remain in the usage log and repository policy; AI assistance is
not misrepresented as exclusively human-written work. REVIEW, GIT, CI, ADR and
official competition IDs retain their names and historical evidence.

The unhyphenated local artifact name .verification/codex03-cadence.json remains
in the measurement report and verification script. Renaming this historical output
would change the executable's output path and break the recorded evidence link.
It is ignored evidence, not a PHASE identifier. Dependencies, generated files,
build outputs, Git internals, local environment secrets and database data are
excluded; historical commits and external pasted attachments are not rewritten.

## REVIEW-03C

The [PHASE-03 report](phase-03-report.md#29-review-03c-frontend-regression-evidence)
records the user's successful existing-account login, correct identity, signed-in
navigation, logout, re-login and intentional session clearing on refresh. No auth
regression was observed in those tested behaviors. Keyboard accessibility and
other unperformed checks are not claimed.

## Validation

Validation covered 31 Markdown files, 75 internal links and five linked heading
anchors: no missing targets or anchors. Updated heading slugs follow the new phase
names. A repository scan found legacy milestone spelling only in this report's
intentional mapping, rename record and deletion command, not in active references.

All 76 pre-existing non-Markdown project files are byte-identical to the start of
this task. The managed Next.js AGENTS.md is also byte-identical. Application source,
scripts, tests, configuration and migrations are therefore unchanged by this pass;
no builds or application tests were necessary. Existing implementation changes
remain intact. Historical build/test/cadence results are not presented as new runs.

The fresh 46-path staging list matches Git's complete modified/deleted/untracked
inventory exactly: no omissions or extra paths, and the index is empty.
Repository documentation formatting (`pnpm format:check`) and `git diff --check`
passed. The repeated scan covered 107 current project-owned files and found no
eligible environment-secret, generated or build artifact files, or new token/
private-key pattern. Its only actual local-secret matches were the pre-existing
public development database example in `.env.example`; values were withheld.
That example remains local-only, not a production credential. No environment file
or database data was edited or moved. No application behavior change is introduced.

## Explicit staging commands

This supersedes the earlier GIT-03 inventory. It covers 46 paths:
32 tracked modifications/deletions and 14 untracked files.
The -A flag is restricted to explicit paths so it includes the tracked deleted
report without staging ignored or unrelated content. The old untracked phase-03
filename needs no deletion entry. Commands are for human execution after approval.

```bat
cd /d D:\KrikPulse
git status --short
git add -A -- .env.example AGENTS.md ARCHITECTURE.md README.md
git add -A -- apps/api/src/app.ts apps/api/src/matches.ts apps/api/src/server.ts apps/worker/package.json
git add -A -- apps/worker/src/index.ts apps/worker/src/simulator.ts docs/ai-usage-log.md docs/api-contract.md
git add -A -- docs/authentication.md docs/codex-02-report.md docs/cricket-rules.md docs/data-model.md
git add -A -- docs/decisions/ADR-006.md docs/dependencies.md docs/foundation-report.md docs/implementation-roadmap.md
git add -A -- docs/phase-02-report.md docs/phase-03-report.md docs/phase-naming-report.md docs/requirements.md
git add -A -- docs/review-02a.md docs/submission-checklist.md docs/test-strategy.md docs/websocket-protocol.md
git add -A -- package.json packages/config/src/index.ts packages/contracts/src/cricket.ts packages/contracts/src/index.ts
git add -A -- packages/cricket-engine/package.json packages/cricket-engine/src/index.ts packages/database/package.json packages/database/prisma/migrations/202612230002_cricket/migration.sql
git add -A -- packages/database/prisma/schema.prisma packages/database/src/cricket.ts packages/database/src/index.ts pnpm-lock.yaml
git add -A -- scripts/demo-data.mjs scripts/provision-demo.mjs scripts/verify-simulator.mjs tests/contract/cricket.test.ts
git add -A -- tests/integration/cricket.test.ts turbo.json
git diff --cached --check
git diff --cached --stat
git diff --cached --name-status
git diff --cached
git status --short
```

After reviewing the staged diff and separately approving commit and push:

```bat
git commit -m "feat(cricket): add persistent scoring engine and always-live match simulator"
git push origin main
```

## Limitations and decision

GO for human approval, not production/full competition acceptance. Hosted PHASE-03
CI, keyboard accessibility, match UI, trusted proxies, Redis recovery, session
persistence improvements, bcrypt capacity, Linux signals and deployed cadence
remain open. Earlier browser errors remain unexplained. No PHASE-04 work started.
No staging, commit, push, reset, history rewrite or database change was performed.
