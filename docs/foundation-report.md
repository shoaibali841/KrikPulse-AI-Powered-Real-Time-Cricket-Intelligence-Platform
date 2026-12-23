# PHASE-01A foundation audit

21 December 2026. Foundation checks passed locally. Human source review is pending. Stop here until approval. The PHASE-01 results below are historical.

## Scope and findings

Reviewed workspace settings, manifests, installed packages, lockfile, three apps, all six shared packages, Prisma, Compose, tests, CI, ignores, README, architecture, contracts, requirements, decisions and AI log. The inventory below covers the proposed first commit. Exclude local environments, dependencies, caches, logs and generated output. Nothing was staged or committed.

Root AGENTS.md governs all phases. apps/web/AGENTS.md adds Next CLI managed guidance and upgrade reminders. Preserved both blocks and excluded that generated file from Prettier to prevent churn. No other project instruction files or conflicts were found.

No hardcoded runtime business records, fabricated feature claims or unnecessary direct dependencies identified. The health literal is required by contract. Status codes, paths, payload limits, branding and design values serve protocol, security and presentation purposes. Test-only example URLs, dummy secret markers, malformed requests, oversized bodies and invalid responses exercise validation and log redaction. No live data was introduced.

A pattern scan of Git-visible files found local examples, Compose references and fixtures. Local .env matched the development example and Git ignored it, .env variants, node_modules, dist and .next. No real credential or sensitive log was identified. Pattern checks cannot prove absence of secrets. No production database or authentication integration exists.

Next previously loaded the entire root environment into its server process. No client leak was observed. Restricted root loading to public development URLs, removed unused secret forwarding from Turbo, restored Next PORT handling and rejected credential-bearing or insecure production endpoints. API production now requires an explicit HTTPS origin. API, worker and Prisma skip the local environment when launched with NODE_ENV=production. Centralized configurable HTTP timeouts with bounds and regression coverage.

## Dependency evidence

All 35 direct declarations across ten manifests matched lockfile importers and installed package versions or workspace links. Windows checks used Node 22.18.0 and pnpm 10.34.10. CI specifies matching versions on Ubuntu. Linux execution remains unverified.

pnpm audit --prod reported no known advisories. pnpm audit found one high severity advisory [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw). pnpm why -r effect traced effect 3.20.0 to @prisma/config 7.10.1 through the development CLI. The reported patched range starts at 3.22.1. Prefer a compatible Prisma release resolving a patched version, or test a narrowly scoped override separately because Prisma pins the dependency. Repeat both audits and Prisma validation after remediation. No dependency changes or reinstall.

## Current verification

Free GiB before and after the build and checks were C 3.32 to 3.31, D 56.04 to 56.00, E 91.59 to 91.58. No images pulled or storage configuration changed.

pnpm format:check passed. pnpm lint passed without warnings. pnpm typecheck passed 12 tasks. pnpm test passed 26 cases in three files (16 configuration, six integration, four contract). pnpm db:validate and docker compose config --quiet passed. One pnpm build verified changed production environment handling. Nine tasks succeeded including six cache hits.

Skipped hosted CI, service startup, browser and endpoint checks. Prior PHASE-01 evidence and user manual checks cover those local services. Official M1-M7 and G1-G2 definitions await PHASE-01B. No compliance mapping or performance results inferred.

Changed AGENTS.md, .prettierignore, .env.example, turbo.json, apps/web/package.json, apps/web/next.config.ts, apps/web/src/lib/env.ts, apps/api/src/server.ts, packages/config/src/index.ts, packages/database/prisma.config.ts, tests/contract/config.test.ts, README.md, docs/ai-usage-log.md and this report.

# PHASE-01 recovery and verification

21 December 2026, Windows, repository root, main. No commit or push.

The three apps, six packages, tests, CI, Compose, documentation and lockfile survived the interruption. The prior install had written metadata but its exit status was unavailable. Recovery reused the store and updated the existing lockfile for ESLint 10 and the direct Next plugin. Repairs covered Windows package filtering, Next navigation, Express declarations and error forwarding, optional Prisma configuration, URL validation, formatting and damaged Markdown punctuation.

Node 22.18.0, pnpm 10.34.10, Docker Engine 29.2.0. The Windows installer used the configured secondary-drive pnpm store. The restricted session reported a project-local fallback. The npm cache and temporary directories were on another drive.

| Free GiB        | C    | D     | E     |
| --------------- | ---- | ----- | ----- |
| Before recovery | 4.12 | 56.10 | 91.72 |
| After build     | 2.58 | 56.08 | 91.55 |

Disk samples during install and build showed sufficient space. C remains tight. No storage settings or existing volumes were changed.

## Local checks

- pnpm install --prefer-offline and pnpm install --frozen-lockfile succeeded.
- pnpm lint passed with zero warnings. pnpm typecheck passed all 12 tasks. pnpm build passed all nine projects.
- pnpm test passed 23 tests across three files after fixing malformed URL handling. Six API integration tests, 13 environment tests and four contract cases.
- pnpm db:validate passed on the model-free schema. pnpm format applied repository formatting.
- docker desktop start, docker version, docker compose config --quiet, docker compose up -d --wait --quiet-pull and docker compose ps confirmed healthy PostgreSQL 17.7 and Redis 7.4.7 on loopback ports 5433 and 6380. Services remain running.
- Node HTTP smoke checks returned 200 and exactly {"status":"ok"} on localhost:4000/api/health. The production Next handler on localhost:3000 returned 200 with required copy, roadmap anchor and working CSS. The browser integration failed during initialization, so visual layout remains unverified.
- API SIGTERM and worker SIGINT handlers were exercised via in-process events. Both logged completion. Temporary application servers closed. OS signal delivery was not tested.
- Reviewed CI steps and local environment exclusions. Hosted Actions and Linux execution remain unverified. Human review and the official M/G mapping are pending.

See README.md and ARCHITECTURE.md for responsibilities, assumptions and pending features. Suggested first commit is feat: establish KrikPulse Phase 1 foundation. Next proposed work is to confirm the rubric and design persistence and authentication.

## Installed direct dependencies

```text
@eslint/js 10.0.1
@next/eslint-plugin-next 16.5.3
@tailwindcss/postcss 4.3.5
@types/cors 2.8.19
@types/express 5.0.6
@types/node 22.20.8
@types/react 19.3.4
@types/react-dom 19.3.0
@types/supertest 6.0.3
cors 2.8.6
eslint 10.17.0
express 5.3.0
globals 16.5.0
helmet 9.0.0
next 16.5.3
prettier 3.10.3
prisma 7.10.1
react 19.3.1
react-dom 19.3.1
supertest 7.3.2
tailwindcss 4.3.5
tsx 4.23.16
turbo 2.11.17
typescript 5.9.3
typescript-eslint 8.76.0
vitest 5.1.2
zod 4.6.7
```

## Historical PHASE-01A proposed first commit inventory

```text
.editorconfig
.env.example
.github/workflows/ci.yml
.gitignore
.prettierignore
.prettierrc
AGENTS.md
ARCHITECTURE.md
README.md
apps/api/package.json
apps/api/src/app.ts
apps/api/src/server.ts
apps/api/tsconfig.json
apps/web/AGENTS.md
apps/web/next.config.ts
apps/web/package.json
apps/web/postcss.config.mjs
apps/web/src/app/globals.css
apps/web/src/app/layout.tsx
apps/web/src/app/page.tsx
apps/web/src/lib/env.ts
apps/web/tsconfig.json
apps/worker/package.json
apps/worker/src/index.ts
apps/worker/tsconfig.json
docker-compose.yml
docs/ai-usage-log.md
docs/api-contract.md
docs/cricket-rules.md
docs/decisions/ADR-001.md
docs/decisions/ADR-002.md
docs/decisions/ADR-003.md
docs/decisions/ADR-004.md
docs/dependencies.md
docs/foundation-report.md
docs/requirements.md
docs/websocket-protocol.md
eslint.config.mjs
package.json
packages/ai/README.md
packages/ai/package.json
packages/ai/src/index.ts
packages/ai/tsconfig.json
packages/config/package.json
packages/config/src/index.ts
packages/config/tsconfig.json
packages/contracts/package.json
packages/contracts/src/index.ts
packages/contracts/tsconfig.json
packages/cricket-engine/README.md
packages/cricket-engine/package.json
packages/cricket-engine/src/index.ts
packages/cricket-engine/tsconfig.json
packages/database/README.md
packages/database/package.json
packages/database/prisma.config.ts
packages/database/prisma/schema.prisma
packages/database/src/index.ts
packages/database/tsconfig.json
packages/logger/package.json
packages/logger/src/index.ts
packages/logger/tsconfig.json
pnpm-lock.yaml
pnpm-workspace.yaml
tests/contract/config.test.ts
tests/contract/health.test.ts
tests/integration/api.test.ts
tsconfig.base.json
turbo.json
vitest.config.ts
```

## GIT-01A development startup repair

The earlier GIT-01 combined runs served Next.js but stalled in both tsx watch tasks. Direct pnpm-filtered development and compiled entrypoints started correctly. Filtered Turbo reproduced the stall even with loose environment forwarding on the worker. Replacing only the API and worker scripts with Node --watch --import tsx isolated the issue to the old watcher launch path under Turbo in this Windows environment. The precise internal cause is unresolved. Strict environment forwarding and shared build dependencies remain intact.

Two clean root pnpm dev runs reported server.started and worker.started alongside Next.js Ready. Both returned 200 on the home page and the exact health JSON. Temporary comments triggered both watchers on insertion and removal. SHA-256 hashes matched the originals after restoration. One automated terminal Ctrl+C per run released both ports and removed the watched processes. The worker logged shutdown completion. The API logged shutdown start on the second run but its final line was not captured. Both compiled handlers separately logged completion on in-process SIGTERM. Human Windows console verification and Linux execution remain pending.

The six planning documents added in PHASE-01B are ai-architecture.md, data-model.md, implementation-roadmap.md, performance-plan.md, submission-checklist.md and test-strategy.md under docs. Together with the historical inventory they account for 76 proposed files. The prior development advisory remains outstanding.
