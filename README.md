# KrikPulse

**AI-Powered Real-Time Cricket Match Centre**  
**Every Ball. Every Fan. In Sync.**

A Phase 1 foundation for **Krikbuzz Live - India AI Open 2026**.
Repository: https://github.com/shoaibali841/KrikPulse-AI-Powered-Real-Time-Cricket-Match-Centre

## Current scope

Implemented: branded responsive landing page, health API, idle worker lifecycle,
strict TypeScript workspace, environment validation, structured logs, local infrastructure,
tests and CI configuration. Only `GET /api/health` is implemented.

Authentication, the always-live `demo` match, scoring, replay, predictions,
leaderboards, chat and all AI features are **pending**. The page does not display
invented scores or imply that these features are available.

## Stack

pnpm Workspaces, Turborepo, TypeScript, Next.js App Router, React, Tailwind,
Express, Zod, Prisma configuration, PostgreSQL, Redis, Vitest, Supertest,
ESLint, Prettier, Docker Compose and GitHub Actions.

Native `ws`, BullMQ, Prisma Client/driver adapter, Redis client and AI SDKs are
planned; they are deliberately not installed until their features need them.
See [dependency decisions](docs/dependencies.md) and the workspace lockfile.

## Structure

- `apps/web`: landing page on port 3000; public environment allowlist.
- `apps/api`: Express app factory and separate HTTP server on port 4000.
- `apps/worker`: executable idle worker; no queues or simulation.
- `packages/config`: runtime server configuration validation.
- `packages/contracts`: health response schema and inferred type.
- `packages/logger`: small structured JSON logger.
- `packages/database`: Prisma 7 configuration and model-free PostgreSQL datasource.
- `packages/cricket-engine`, `packages/ai`: reserved package boundaries with no behavior.
- `tests/contract`, `tests/integration`: executable foundation tests.
- `docs`: contracts, rules, traceability, ADRs and AI usage log.
- `.github/workflows/ci.yml`: Linux verification pipeline.

Future feature directories will be created when code needs them. See [architecture](ARCHITECTURE.md).

## Prerequisites

- Node.js **>=22.18.0 <23** (CI uses 22.18.0).
- pnpm **10.34.10**.
- Docker Engine and Docker Compose v2 or newer for local infrastructure.
- Available localhost ports 3000, 4000, 5433 and 6380.

No production credentials or AI API key are needed for Phase 1.

## Local setup

Run commands from the repository root:

```sh
pnpm install --frozen-lockfile
```

Copy `.env.example` to `.env` without overwriting an existing file:

- PowerShell: `Copy-Item .env.example .env` (only if `.env` does not exist).
- Linux/macOS: `cp -n .env.example .env`.

Review the local-only credentials before starting services:

```sh
docker compose config --quiet
docker compose up -d --wait
pnpm dev
```

Open http://localhost:3000. The API at http://localhost:4000/api/health returns
exactly `{"status":"ok"}`. This is **process liveness**, not a database/Redis readiness check.
The foundation apps can run without Docker because they do not yet use the services.

Wait for Next.js Ready, API server.started with the configured port and worker.started with mode idle-foundation. The worker intentionally generates no jobs. Verify the default API from another terminal (use curl.exe on Windows or curl on Linux).

```sh
curl -fsS http://localhost:4000/api/health
```

Expect HTTP 200 and exactly `{"status":"ok"}`. For independent startup, stop the combined runner first, then run each of these commands in a separate terminal at the repository root. Turbo builds the selected app's shared dependencies first.

```sh
pnpm exec turbo run dev --filter=@krikpulse/web
pnpm exec turbo run dev --filter=@krikpulse/api
pnpm exec turbo run dev --filter=@krikpulse/worker
```

If startup stalls, check the Node and pnpm versions, port ownership and the first failing task. For startup.failed review NODE_ENV, API_PORT, WEB_ORIGIN and timeout bounds without printing secrets. For EADDRINUSE choose an available port or stop your previous runner. The API and worker use Node watch mode with the tsx loader. A source save should log a restart and a new startup event. Restart the root command after editing the root environment.

Press Ctrl+C once and check that both listeners close before starting again.

Production-style local starts after
`pnpm build`: `pnpm --filter @krikpulse/api start`,
`pnpm --filter @krikpulse/web start`, and `pnpm --filter @krikpulse/worker start`.

```sh
docker compose stop
# Optional removal of this project's stopped containers/network; volumes remain:
docker compose down
```

Never add `--volumes` / `-v` to teardown commands if you need to retain data.
Do not stop other projects to free ports. Change POSTGRES_PORT/REDIS_PORT and the
corresponding connection URLs instead.

## Environment

API, worker and Prisma read the root .env outside production. Existing environment values win. Set NODE_ENV=production explicitly in deployments and provide an HTTPS WEB_ORIGIN to the API. Next reads only the two public URLs from the root file during development. For production builds supply HTTPS and WSS URLs through the build environment if needed. Both can be omitted while the page is static. Do not include credentials, queries or fragments. Keep local defaults out of deployments.

Set PORT in the shell to change the Next port (default 3000) and update WEB_ORIGIN accordingly. API_REQUEST_TIMEOUT_MS defaults to 30000. API_HEADERS_TIMEOUT_MS defaults to 10000 and must fit within the request deadline. API_SHUTDOWN_TIMEOUT_MS defaults to 10000. Each takes positive integer milliseconds up to 2147483647.

| Variable                                      | Use in this phase                                                    |
| --------------------------------------------- | -------------------------------------------------------------------- |
| NODE_ENV                                      | Validated enum for API/worker; framework-managed for web             |
| API_PORT                                      | Validated integer 1-65535; default 4000                              |
| WEB_ORIGIN                                    | Exact origin, no trailing slash. Local default http://localhost:3000 |
| DATABASE_URL                                  | Prisma CLI configuration; no application DB connection yet           |
| REDIS_URL                                     | Reserved; no Redis connection yet                                    |
| JWT_SECRET                                    | Reserved, optional, unused until auth is built                       |
| GEMINI_API_KEY, GEMINI_MODEL                  | Reserved, optional, unused until AI is built                         |
| NEXT_PUBLIC_API_URL                           | Public HTTP(S) URL, validated separately                             |
| NEXT_PUBLIC_WS_URL                            | Public WS(S) URL; socket endpoint is not implemented                 |
| POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB | Required by Compose; example values are local-only                   |
| POSTGRES_PORT, REDIS_PORT                     | Local host ports, default 5433/6380                                  |

Only consumed configuration is validated. Future features must validate their own
required credentials before starting. Public Next variables are embedded at build
time and must never contain secrets. API logs exclude request bodies, raw errors,
headers, query strings and environment objects. Do not add such values to logger fields.

## Commands and verification

| Command                       | Purpose                                                 |
| ----------------------------- | ------------------------------------------------------- |
| pnpm dev                      | Build shared packages, then watch all three apps        |
| pnpm build                    | Build packages in dependency order, then apps           |
| pnpm lint                     | ESLint across workspace                                 |
| pnpm typecheck                | Check apps and packages; generate Next route types      |
| pnpm test                     | Build shared packages and run Vitest/Supertest          |
| pnpm format                   | Format source and documentation                         |
| pnpm format:check             | Check formatting                                        |
| pnpm db:validate              | Validate the model-free Prisma datasource configuration |
| docker compose config --quiet | Validate local Compose configuration                    |
| docker compose ps             | Inspect infrastructure health                           |

Shared package changes require rebuilding that package (or restarting `pnpm dev`);
this foundation does not run extra persistent package compilation watchers.
Turbo caches deterministic build/typecheck results. Runtime development tasks are uncached.
Tests and lint run directly from the root and do not use Turbo result caching.

CI installs with the frozen lockfile and runs format, lint, types, tests, Prisma validation,
build and Compose validation. CI does not need a running database or production credentials.
The tests do not establish the future throughput/replay/AI acceptance criteria.

## Test logins

**Pending** - authentication is not implemented. No demo credentials exist.

## Project documentation

- [Architecture](ARCHITECTURE.md)
- [Requirement traceability](docs/requirements.md)
- [HTTP contracts](docs/api-contract.md)
- [WebSocket protocol proposal](docs/websocket-protocol.md)
- [Cricket rules and open decisions](docs/cricket-rules.md)
- [AI usage log - human review pending](docs/ai-usage-log.md)
- [Verification report](docs/foundation-report.md)

## CODEX-01B planning guide

The official problem is **Krikbuzz Live: a live cricket match centre with AI.** KrikPulse remains the product name. [Official coverage and rubric](docs/requirements.md) describe planned acceptance. Only the foundation is implemented.

- [Data model](docs/data-model.md) and [AI architecture](docs/ai-architecture.md)
- [Test strategy](docs/test-strategy.md) and [performance plan](docs/performance-plan.md)
- [Implementation roadmap](docs/implementation-roadmap.md) and [submission checklist](docs/submission-checklist.md)
