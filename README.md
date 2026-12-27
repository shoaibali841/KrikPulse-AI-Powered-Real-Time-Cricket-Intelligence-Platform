# KrikPulse

**AI-Powered Real-Time Cricket Intelligence Platform**

**Every Ball. Every Fan. In Sync.**

A live cricket match centre for **Krikbuzz Live - India AI Open 2026**.
[GitHub repository](https://github.com/shoaibali841/KrikPulse-AI-Powered-Real-Time-Cricket-Intelligence-Platform)

## Production and evaluator access

**Production URL:** [Open KrikPulse](https://krikpulse-live-india-ai-open-2026.vercel.app)

Use **Log in** with this intentionally public evaluator **fan** account:

- Email: `demo.fan@example.com`
- Password: `KrikPulse@Demo2026!`

These credentials were supplied for publication by the project owner; they are not
an administrator or infrastructure account. Login was not independently retested
during this documentation update. Do not use this shared account for private data.

The owner reports the production stack operational: **Vercel** hosts Next.js;
**Railway** hosts the Express HTTP/native WebSocket API, simulator worker and
private Redis; **Supabase PostgreSQL** (session pooler, port 5432, verified TLS)
stores persistent truth. **Google Gemini** supplies moderated/grounded AI when
configured and available within free quotas. The browser uses HTTPS/WSS; secrets
stay on the server. See [architecture and diagram](ARCHITECTURE.md) and
[deployment configuration](docs/phase-08a-report.md).

## Implemented features and acceptance limits

| Feature                     | Implementation and current limits                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Accounts and roles          | PostgreSQL signup/login, JWT fan/admin authorization, Redis rate limits; browser session clears on refresh.                                                              |
| Persistent cricket          | Stable `demo` match, legal-ball scoring, innings/cycle transitions, results and monotonic persisted ball sequences.                                                      |
| Live match centre           | Responsive scorecard/feed, native WebSocket delivery, ordered replay/reconnect, loading/error/offline states; deployed 50-client latency acceptance remains unverified.  |
| Predictions and leaderboard | Per-over buckets, lock at over start, persisted settlement and live standings.                                                                                           |
| Chat                        | Authenticated fan chat, shared five-attempts-per-ten-second limit, AI moderation; unavailable moderation fails closed.                                                   |
| Commentary                  | Grounded, labelled fallback independent of AI latency; optional asynchronous AI enrichment with leases and durable publication. Fallback is not AI-generated commentary. |
| Ask AI                      | Grounded fact selection; labelled deterministic outage answers for supported current-match statistics, including top scorer; unsupported facts are not invented.         |
| Additional features         | Three-highlight innings summaries, wicket push notifications, offline PWA scorecard and voice Ask are not implemented.                                                   |

PHASE-08B prioritizes fresh fallback over historical AI retries, adds quota
cooldown and safe failure diagnostics, supports separate model settings, and
defaults background AI off to reserve provider capacity for Ask/moderation.
See [the PHASE-08B report](docs/phase-08b-report.md) for exact settings, tests,
deployment steps and rollback. Repository implementation does not establish that
the latest hotfix/settings have been deployed or accepted by an evaluator.

Remaining limitations: previously reported hosted ball intervals reached 3.749
seconds, above the <=3-second requirement. The documented cadence adjustment
needs hosted remeasurement. Sustained per-ball AI coverage is not achieved under
the observed free quota; cooldown is process-local, not a shared daily budget.
Free hosting uptime, growing history/storage, proxy-aware authentication limiting,
Linux shutdown/recovery and complete keyboard/screen-reader acceptance remain
open. REVIEW-06 real-provider samples and prior automated results are historical
evidence, not a claim of full M6 or production performance acceptance.

AI assistance is disclosed in the [AI usage log](docs/ai-usage-log.md).
The [official requirement register](docs/requirements.md) and
[API contract register](docs/api-contract.md) preserve detailed scope and evidence.

## Required API surface

Source routes match all 11 entries recorded from the participant-supplied official
brief. This is a source/document comparison, not a new hosted endpoint test:

| Method    | Endpoint                                  |
| --------- | ----------------------------------------- |
| GET       | `/api/health` — exactly `{"status":"ok"}` |
| POST      | `/api/auth/signup`                        |
| POST      | `/api/auth/login`                         |
| GET       | `/api/matches`                            |
| GET       | `/api/matches/:id/balls?since=<seq>`      |
| WebSocket | `/ws?matchId=<id>&since=<seq>`            |
| POST      | `/api/matches/:id/predictions`            |
| GET       | `/api/matches/:id/leaderboard`            |
| POST      | `/api/matches/:id/chat`                   |
| POST      | `/api/matches/:id/ask` — `{answer}`       |
| POST      | `/api/matches/:id/simulate` — admin only  |

## Stack

pnpm Workspaces, Turborepo, TypeScript, Next.js App Router, React, Tailwind,
Express, Zod, Prisma configuration, PostgreSQL, Redis, Vitest, Supertest,
ESLint, Prettier, Docker Compose and GitHub Actions.

Native `ws` is installed for PHASE-04. BullMQ and AI SDKs remain deferred.
See [dependency decisions](docs/dependencies.md) and the workspace lockfile.

## Structure

- `apps/web`: match centre and signup/login pages on port 3000; in-memory sessions.
- `apps/api`: Express HTTP server and native WebSocket hub on port 4000 by default.
- `apps/worker`: database-coordinated simulator and independent durable commentary loop.
- `packages/config`: runtime server configuration validation.
- `packages/contracts`: health, authentication, cricket state and delivery schemas/types.
- `packages/logger`: small structured JSON logger.
- `packages/database`: Prisma 7 users, cricket persistence, atomic advancement and migrations.
- `packages/cricket-engine`: pure scoring, strike, extras, completion and result logic.
- `packages/ai`: bounded Gemini adapter and verified fact selection.
- `tests/contract`, `tests/integration`: executable foundation tests.
- `docs`: contracts, rules, traceability, ADRs and AI usage log.
- `.github/workflows/ci.yml`: Linux verification pipeline.

Future feature directories will be created when code needs them. See [architecture](ARCHITECTURE.md).

## Prerequisites

- Git for cloning the repository.
- Node.js **>=22.18.0 <23** (CI uses 22.18.0).
- pnpm **10.34.10**.
- A running Docker Engine and Docker Compose with support for `up --wait` for local infrastructure.
- Available localhost ports 3000, 4000, 5433 and 6380.

Local database credentials and a generated JWT secret are required. Gemini key/model
are required for real AI behavior; ordinary automated tests need no live AI key.

## Local setup

### Clone and install

From the parent directory where you want to create the project, run the following in PowerShell or a Linux/macOS shell. If you already have a checkout, skip the clone and change to its root.

```sh
git clone https://github.com/shoaibali841/KrikPulse-AI-Powered-Real-Time-Cricket-Intelligence-Platform KrikPulse
cd KrikPulse
pnpm install --frozen-lockfile
```

The root and workspace package.json files declare dependencies. pnpm-workspace.yaml selects the apps and shared packages, and pnpm-lock.yaml records the resolved versions. Use the pinned pnpm version above. Run all remaining commands from the repository root.

### Configure the local environment

Copy [.env.example](.env.example) once. Both commands preserve an existing .env file.

**Windows PowerShell**

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

**Linux/macOS**

```sh
test -e .env || cp .env.example .env
```

Review the [environment settings](#environment) before startup. Keep credentials local. If you change database credentials or ports, update the corresponding connection URLs too.

Generate a random signing secret and set JWT_SECRET in the ignored `.env`; it has
no default. Follow [authentication setup](docs/authentication.md) for generation,
test database isolation and optional admin provisioning.

### Start the services and apps

```sh
docker compose config --quiet
docker compose up -d --wait
docker compose ps
pnpm db:generate
pnpm db:deploy
pnpm demo:provision
pnpm dev
```

Check that PostgreSQL and Redis are healthy. The API connects to both before listening.

Wait for Next.js to report `Ready`, the API to log `server.started` and the worker to
log `worker.started` followed by `ball.committed`. Provisioning is explicit and
idempotent; it never resets existing progress. The worker fails with an actionable
message if the demo is missing. Use `GET /api/matches` and
`GET /api/matches/demo/balls?since=0` to inspect real simulated scores/history.

- Frontend at http://localhost:3000
- API base at http://localhost:4000; [GET /api/health](http://localhost:4000/api/health) remains public.

### Verify API health

In a second terminal, expect HTTP 200 and exactly `{"status":"ok"}`. This checks API process liveness only.

**Windows PowerShell**

```powershell
curl.exe -i -fsS http://localhost:4000/api/health
```

**Linux/macOS**

```sh
curl -i -fsS http://localhost:4000/api/health
```

### Run apps independently

Stop the combined runner first. Run each selected command in its own terminal. Turbo builds shared dependencies before starting the app.

```sh
pnpm exec turbo run dev --filter=@krikpulse/web
pnpm exec turbo run dev --filter=@krikpulse/api
pnpm exec turbo run dev --filter=@krikpulse/worker
```

### Troubleshooting and shutdown

- If installation fails, check `node --version` and `pnpm --version` against the prerequisites. A frozen lockfile error can indicate mismatched manifests and lockfile. Check that they came from the same revision.
- If Compose cannot connect, start Docker and check `docker compose ps`.
- For `startup.failed`, check NODE_ENV, API_PORT, WEB_ORIGIN and timeout bounds without printing secrets. Restart after editing .env.
- For `EADDRINUSE`, stop your previous runner or choose a free port. The API and worker use Node watch mode with the tsx loader. Saving a source file should log a restart and a new startup event.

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

API, worker and Prisma read the root .env outside production. Existing environment values win. Set NODE_ENV=production explicitly in deployments and provide an HTTPS WEB_ORIGIN to the API. Next reads its seven public URL/timeout/history settings from the root file during development. Production builds must receive the actual HTTPS API and WSS URLs through the build environment. Do not include credentials, queries or fragments in public URLs. Keep local defaults out of deployments.

Set PORT in the shell to change the Next port (default 3000) and update WEB_ORIGIN accordingly. API_REQUEST_TIMEOUT_MS defaults to 30000. API_HEADERS_TIMEOUT_MS defaults to 10000 and must fit within the request deadline. API_SHUTDOWN_TIMEOUT_MS defaults to 10000. Each takes positive integer milliseconds up to 2147483647.

| Variable                                      | Use in this phase                                                          |
| --------------------------------------------- | -------------------------------------------------------------------------- |
| NODE_ENV                                      | Validated enum for API/worker; framework-managed for web                   |
| API_PORT                                      | Validated integer 1-65535; default 4000                                    |
| WEB_ORIGIN                                    | Exact origin, no trailing slash. Local default http://localhost:3000       |
| DATABASE_URL                                  | Required PostgreSQL connection for API, provisioning and migrations        |
| REDIS_URL                                     | Required Redis connection for shared authentication rate limits            |
| JWT_SECRET                                    | Required random signing key, at least 64 hexadecimal characters            |
| GEMINI_API_KEY, GEMINI_MODEL                  | Private provider configuration; see PHASE-06 report for operational limits |
| NEXT_PUBLIC_API_URL                           | Public HTTP(S) URL, validated separately                                   |
| NEXT_PUBLIC_WS_URL                            | Public WS(S) URL for the implemented native `/ws` endpoint                 |
| POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB | Required by Compose; example values are local-only                         |
| POSTGRES_PORT, REDIS_PORT                     | Local host ports, default 5433/6380                                        |

Only consumed configuration is validated. Future features must validate their own
required credentials before starting. Public Next variables are embedded at build
time and must never contain secrets. API logs exclude request bodies, raw errors,
headers, query strings and environment objects. Do not add such values to logger fields.

## Commands and verification

| Command                       | Purpose                                                                |
| ----------------------------- | ---------------------------------------------------------------------- |
| pnpm dev                      | Build shared packages, then watch all three apps                       |
| pnpm build                    | Build packages in dependency order, then apps                          |
| pnpm lint                     | ESLint across workspace                                                |
| pnpm typecheck                | Check apps and packages; generate Next route types                     |
| pnpm test                     | Build shared packages and run Vitest/Supertest                         |
| pnpm format                   | Format source and documentation                                        |
| pnpm format:check             | Check formatting                                                       |
| pnpm db:validate              | Validate the user/cricket schema and datasource configuration          |
| pnpm demo:provision           | Create fictional demo participants without resetting progress          |
| pnpm simulator:verify         | Run two workers and restart checks against validated TEST_DATABASE_URL |
| pnpm realtime:verify          | Measure 50 native clients across two API processes for 60 seconds      |
| docker compose config --quiet | Validate local Compose configuration                                   |
| docker compose ps             | Inspect infrastructure health                                          |

Shared package changes require rebuilding that package (or restarting `pnpm dev`);
this foundation does not run extra persistent package compilation watchers.
Turbo caches deterministic build/typecheck results. Runtime development tasks are uncached.
Tests and lint run directly from the root and do not use Turbo result caching.

CI installs with the frozen lockfile, starts isolated PostgreSQL/Redis services and
runs generation, migrations, format, lint, types, tests, Prisma validation,
build and Compose validation. No production credentials are needed. Locally set
TEST_DATABASE_URL to an isolated database and run `pnpm test:prepare` before `pnpm test`.
PHASE-04 provides local replay/load evidence in its report. Deployed capacity and
AI acceptance remain unverified.

## Test logins

The public production evaluator login is listed above; local accounts are not
automatically provisioned. Register through `/signup`, or provision an administrator
explicitly with `pnpm admin:provision` using the [secure workflow](docs/authentication.md).

## Project documentation

- [PHASE-08A deployment configuration and verification](docs/phase-08a-report.md)
- [Architecture](ARCHITECTURE.md)
- [Requirement traceability](docs/requirements.md)
- [HTTP contracts](docs/api-contract.md)
- [WebSocket protocol](docs/websocket-protocol.md)
- [Cricket rules and open decisions](docs/cricket-rules.md)
- [AI usage log - human review pending](docs/ai-usage-log.md)
- [Verification report](docs/foundation-report.md)

## PHASE-01B planning guide

The official problem is **Krikbuzz Live: a live cricket match centre with AI.** KrikPulse remains the product name. [Official coverage and rubric](docs/requirements.md) preserve the original planning and phase-specific acceptance history; current implementation and limitations are summarized above.

- [Data model](docs/data-model.md) and [AI architecture](docs/ai-architecture.md)
- [Test strategy](docs/test-strategy.md) and [performance plan](docs/performance-plan.md)
- [Implementation roadmap](docs/implementation-roadmap.md) and [submission checklist](docs/submission-checklist.md)
