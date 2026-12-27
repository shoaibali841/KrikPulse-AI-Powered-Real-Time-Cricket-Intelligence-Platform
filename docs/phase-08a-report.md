# PHASE-08A — Production deployment compatibility

Status: compatibility changes ready for human review; hosted acceptance pending.
Date: 2026-12-27. Assistance: OpenAI Codex; no deployment was performed.

## Changes and security decisions

- Shared authentication configuration retains production `rediss://` by default.
  `REDIS_ALLOW_RAILWAY_PRIVATE=true` permits `redis://` only with nonempty,
  well-formed username/password and one valid service label before
  `.railway.internal`. Public, deceptive, nested and trailing-dot hosts are rejected,
  as are query/fragment modifiers and invalid database paths. All API Redis clients
  (authentication, social rate limiting and realtime publisher/subscriber) receive
  this same validated configuration. The worker does not consume Redis.
- The exception relies on Railway's encrypted private-network transport, **not
  Redis application-layer TLS**. Use only within the same Railway environment;
  hostname validation is not proof of the deployment's network configuration.
  See [Railway private networking](https://docs.railway.com/networking/private-networking/how-it-works).
- PostgreSQL production URLs require exactly one `sslmode=verify-full` parameter.
  Duplicate values are rejected because node-postgres uses the last query value.
  Certificate and hostname verification remain enabled. Existing PrismaPg uses
  the URL's `sslrootcert`; no SSL object or insecure verification override is added.
- API port precedence is explicit `API_PORT`, then `PORT`, then local default 4000.
  Both configured values use the existing valid-port bounds. Existing Node listen
  behavior binds the unspecified interface, allowing container access.
- Express proxy trust stays false. Forwarded headers cannot spoof limiter identity.
  Behind Railway, authentication attempts can share a proxy-IP quota; a verified
  proxy boundary is still required for reliable per-client limits. No guessed hop
  count or blanket trust is introduced. WebSocket exact-origin checks and global
  per-process upgrade admission remain unchanged.
- Turbo includes all seven public frontend settings in its build environment/hash.
  Server secrets remain outside build-task environments. Root `.env` files are no
  longer global build hash inputs: production builds use explicit public variables,
  while development tasks are uncached. Local production builds must likewise
  supply public variables explicitly. No runtime secrets are embedded in the web.

Changed files: `.env.example`, `packages/config/src/index.ts`, `turbo.json`,
`tests/contract/deployment.test.ts`, `README.md`, `docs/authentication.md`,
`docs/ai-usage-log.md`, and this report. No schema, dependency, scoring, replay,
prediction settlement, HTTP contract or WebSocket contract change.

## Portable database certificate

Human setup only: download the project's approved CA certificate from Supabase's
dashboard and Base64-encode that public PEM into `DATABASE_CA_CERT_BASE64` on both
Railway services. This variable is read by the start command below, not by Zod or
the application. Confirm the certificate's origin before supplying it. Parsing a
certificate validates its format, not whether its issuer should be trusted.
See [Supabase SSL](https://supabase.com/docs/guides/platform/ssl-enforcement) and
[connection instructions](https://supabase.com/docs/guides/database/psql).

Set each service's private `DATABASE_URL` to its existing Supabase **session pooler
on port 5432**, replacing only the nonportable CA path. Template, not a credential:

```text
postgresql://<session-pooler-user>:<percent-encoded-password>@<session-pooler-host>:5432/postgres?sslmode=verify-full&sslrootcert=/tmp/krikpulse-ca.crt
```

The start commands recreate the CA file with mode 0600 before starting Node. The
same path/URL is available to Prisma CLI inside that container. Do not mix a second
SSL object with URL SSL options; [node-postgres documents their precedence](https://node-postgres.com/features/ssl).
No certificate, secret file, database connection or production migration was
accessed during this phase. Actual hosted TLS acceptance remains a human check.

## Railway service configuration

Use Railpack, repository root (empty Root Directory), Node 22.x satisfying
`>=22.18.0 <23`, and the pinned `pnpm@10.34.10`. Set
`RAILPACK_INSTALL_CMD=pnpm install --frozen-lockfile --prod=false` on both services:
TypeScript, Turbo and Prisma build tooling require development dependencies even
when `NODE_ENV=production`. These are instructions, not an installation performed
in this phase. See [Railpack overrides](https://railpack.com/config/environment-variables/).

Run one API and one worker replica initially. Share the same database and AI model.
Supply these service variables through Railway's private variable interface:

| Variable                   | Both API and worker                                          |
| -------------------------- | ------------------------------------------------------------ |
| NODE_ENV                   | production                                                   |
| DATABASE_URL               | Private session-pooler URL above                             |
| DATABASE_CA_CERT_BASE64    | Approved public CA PEM encoded as Base64                     |
| DATABASE_TIMEOUT_MS        | 10000                                                        |
| AI_PROVIDER                | gemini                                                       |
| GEMINI_API_KEY             | Private existing free-tier key                               |
| GEMINI_MODEL               | Existing human-verified provider model ID; do not invent one |
| AI_CONCURRENCY             | 1                                                            |
| AI_RETRIES                 | 0                                                            |
| AI_TIMEOUT_MS              | 3000                                                         |
| AI_MAX_OUTPUT_TOKENS       | 256                                                          |
| AI_RESPONSE_BYTES          | 16384                                                        |
| AI_RETRY_BASE_MS           | 250                                                          |
| SIM_INTERVAL_MS            | 2000                                                         |
| SIM_POLL_MS                | 250                                                          |
| SIM_RETRY_BASE_MS          | 250                                                          |
| SIM_RETRY_MAX_MS           | 2000                                                         |
| SIM_MAX_FAILURES           | 8                                                            |
| SIM_TRANSACTION_TIMEOUT_MS | 5000                                                         |
| WORKER_SHUTDOWN_TIMEOUT_MS | 10000                                                        |

API-only settings:

| Variable                    | Value                                                          |
| --------------------------- | -------------------------------------------------------------- |
| DATABASE_POOL_MAX           | 3                                                              |
| API_PORT                    | Omit; Railway's injected PORT is used                          |
| WEB_ORIGIN                  | https://krikpulse-live-india-ai-open-2026.vercel.app           |
| REDIS_URL                   | `${{Redis.REDIS_URL}}`                                         |
| REDIS_ALLOW_RAILWAY_PRIVATE | true                                                           |
| REDIS_TIMEOUT_MS            | 5000                                                           |
| JWT_SECRET                  | Private random signing key, at least 64 hexadecimal characters |
| JWT_ISSUER                  | krikpulse-api                                                  |
| JWT_AUDIENCE                | krikpulse-clients                                              |
| JWT_TTL_SECONDS             | 900                                                            |
| PASSWORD_HASH_COST          | 12                                                             |
| AUTH_RATE_MAX               | 20                                                             |
| AUTH_RATE_WINDOW_SECONDS    | 900                                                            |
| API_REQUEST_TIMEOUT_MS      | 30000                                                          |
| API_HEADERS_TIMEOUT_MS      | 10000                                                          |
| API_SHUTDOWN_TIMEOUT_MS     | 10000                                                          |
| WS_CHANNEL                  | krikpulse:balls                                                |
| WS_MAX_CONNECTIONS          | 100                                                            |
| WS_UPGRADES_PER_SECOND      | 25                                                             |
| WS_RECONCILE_MS             | 250                                                            |
| WS_METRICS_MS               | 60000                                                          |
| PUB_BATCH                   | 10                                                             |
| PUB_POLL_MS                 | 250                                                            |
| SOCIAL_HISTORY_LIMIT        | 50                                                             |
| SOCIAL_REDIS_QUEUE_MAX      | 100                                                            |
| ASK_RATE_MAX                | 5                                                              |
| ASK_RATE_WINDOW_MS          | 60000                                                          |

Replace `Redis` in the reference if the existing service has another name. Verify
it resolves to authenticated `redis://<service>.railway.internal`, never the public
TCP-proxy URL. [Railway Redis](https://docs.railway.com/databases/redis) and
[service references](https://docs.railway.com/variables) describe this wiring.
Keep unlisted realtime settings at their validated defaults in `.env.example`;
in particular replay batch 100, replay buffer 200 and payload/buffer limits remain.
Do not copy the example's local credentials or local endpoints into production.

API build command:

```sh
pnpm exec turbo run build --filter=@krikpulse/api...
```

API Railpack start command (one line, repository root):

```sh
node -e "const pem=Buffer.from(process.env.DATABASE_CA_CERT_BASE64||'','base64'); new (require('node:crypto').X509Certificate)(pem); require('node:fs').writeFileSync('/tmp/krikpulse-ca.crt',pem,{mode:0o600});" && exec node apps/api/dist/server.js
```

Railpack start commands run in a shell; `exec` preserves signal delivery to Node.
This is not a Docker exec-form command. See [Railway start commands](https://docs.railway.com/deployments/start-command).
Generate an HTTPS domain for the API, point it at the assigned port and use
`/api/health` as the health endpoint. Health alone is not proof of database/Redis
readiness or end-to-end feature health. Do not expose a public Redis endpoint.

Worker-only settings:

```text
DATABASE_POOL_MAX=2
COMMENTARY_POLL_MS=1000
COMMENTARY_LEASE_MS=15000
COMMENTARY_RETRY_MAX_MS=60000
```

Worker build command:

```sh
pnpm exec turbo run build --filter=@krikpulse/worker...
```

Worker Railpack start command (one line, repository root):

```sh
node -e "const pem=Buffer.from(process.env.DATABASE_CA_CERT_BASE64||'','base64'); new (require('node:crypto').X509Certificate)(pem); require('node:fs').writeFileSync('/tmp/krikpulse-ca.crt',pem,{mode:0o600});" && exec node apps/worker/dist/index.js
```

The worker requires no public domain, Redis URL or JWT secret. Runtime commands
use Node directly so Turbo's build environment filtering cannot strip secrets.
Private Railway DNS is a runtime facility; do not connect to services during builds.

## Vercel configuration

Select Next.js, Root Directory `apps/web`, Node 22.x, and include source files
outside the Root Directory. Keep Next.js's default `.next` output directory.
Workspace commands explicitly move back to repository root:

```sh
# Install override
cd ../.. && pnpm install --frozen-lockfile --prod=false
# Build override
cd ../.. && pnpm exec turbo run build --filter=@krikpulse/web...
```

See [Vercel Turborepo configuration](https://vercel.com/docs/monorepos/turborepo).
Configure these **build-time public** values for the production deployment:

```text
NEXT_PUBLIC_API_URL=https://<actual-Railway-API-domain>
NEXT_PUBLIC_WS_URL=wss://<actual-Railway-API-domain>/ws
NEXT_PUBLIC_AUTH_TIMEOUT_MS=15000
NEXT_PUBLIC_LIVE_TIMEOUT_MS=15000
NEXT_PUBLIC_RECONNECT_BASE_MS=500
NEXT_PUBLIC_RECONNECT_MAX_MS=15000
NEXT_PUBLIC_HISTORY_LIMIT=100
```

The actual Railway domain must be supplied by the human; no hosted URL was
invented or verified. Confirm the planned Vercel origin is assigned to this project
and exactly matches WEB_ORIGIN (no trailing slash). Preview origins are not
implicitly authorized. Rebuild the frontend when public values change. Do not put
database, Redis, JWT, admin or Gemini secrets in Vercel or NEXT_PUBLIC variables.

## Human-only production provisioning

The user reports all five migrations already applied and migration status current.
That is historical user evidence, not a new production check. No migration is
needed for this hotfix. Do not reset, truncate, reseed destructively or run local
test preparation against production.

After building the API, enter its Railway container at repository root with the
service variables above and CA file present. Run the existing idempotent demo
provisioner before enabling the worker:

```sh
node scripts/provision-demo.mjs
```

For an admin, supply ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD privately through
temporary service variables, then run the existing compiled provisioner:

```sh
node apps/api/dist/provision-admin.js
```

It does not overwrite an existing account or promote an email collision. Remove
temporary admin inputs after success. Never put passwords in command arguments,
terminal output or Git. These commands intentionally write the requested records
when the human runs them; **neither command was executed in this phase**.

## Verification

- Targeted `deployment.test.ts`, `config.test.ts` and `auth.test.ts`: **62/62 passed**.
  Covers secure defaults, private Redis opt-in and rejected host/credential cases,
  development compatibility, unambiguous PostgreSQL TLS, PORT precedence/bounds,
  forged forwarding headers and conservative resource settings. Synthetic inputs
  only; no database, Redis or live Gemini requests.
- Relevant production build: **9/9 tasks passed**, none cached. Includes API,
  worker, frontend and shared dependencies; Prisma client generated without a
  database connection. Public endpoint defaults at build time do not constitute
  hosted endpoint verification.
- Relevant typecheck: **15/15 tasks passed**, including six cached dependency
  builds and nine typecheck tasks. Build/typecheck used NODE_ENV=production with
  DATABASE_URL absent, preventing local dotenv loading.
- Changed Markdown/TypeScript/JSON formatting and targeted ESLint passed.
  `git diff --check` and `git diff --cached --check` passed; the index is empty.
  A focused candidate scan found no private keys/provider tokens or large files.
  Credential-URL matches were only explicit synthetic test fixtures and the
  existing local-only `.env.example` value. Tracked/untracked filename checks
  found no secret environment files or generated artifacts; ignored environment,
  Prisma output and build paths were confirmed without reading their contents.
  This pattern scan is not a guarantee that every possible secret is detectable.
- No integration/load rerun, Docker startup, production command or actual
  secret-file read. Prior CI success comes from the user's brief.

## Limitations and human acceptance

**GO for review of compatibility changes; NO-GO for a claim of verified,
continuously available zero-cost production.**

Railway's [free-plan documentation](https://docs.railway.com/pricing/free-plan)
describes finite included usage and service stops when it is exhausted. Verify
the existing account's current free eligibility, credits, memory, service/volume
limits and region before deployment. Three services consume the available budget;
continuous polling prevents useful sleep and generates ongoing compute/network
usage. Do not enable billing, paid add-ons or upgrades. This phase cannot guarantee
uninterrupted hosting at zero cost.

One independent Gemini request per two-second delivery is about 43,200 requests
per day before chat/Q&A and commentary retries. Free-tier quotas cannot sustain
this indefinitely. Concurrency 1 and zero immediate provider retries bound bursts,
not total demand: durable commentary retries still occur. Labelled deterministic
fallback is not successful AI-generated commentary. No batching redesign or AI
quota optimization was implemented.

Persistent balls, replay/outbox records and social activity continue to grow;
storage/egress retention remains unresolved. Pool limits 3+2 are conservative
configuration values, not a capacity measurement. Resource ceilings, bcrypt cost,
proxy-aware identity, Redis recovery, Linux shutdown and deployed delivery latency
remain to be verified. In-memory browser sessions still clear on refresh.

Human checklist:

1. Confirm zero-cost account limits and the approved CA, session-pooler hostname,
   private Redis reference, exact frontend origin and existing Gemini model ID.
2. Build/start services using the settings above; verify CA creation, full TLS
   validation, assigned API port and Redis publisher/subscriber readiness without
   printing credentials. Perform the explicit provisioning steps only once needed.
3. Verify HTTPS health, real persisted demo state, WSS ball frames, reconnect replay
   and delivery cadence. Confirm a nonmatching browser origin is rejected.
4. Test signup/login/logout, predictions, leaderboard, moderated chat, labelled
   commentary and grounded Q&A; distinguish real provider success from fallback.
5. Verify proxy/IP behavior before public multi-user acceptance; measure resource
   usage, free quotas and database growth. Check Linux signal/shutdown and Redis
   outage/recovery behavior. Run hosted CI through the normal human workflow.

No hosted result, accessibility result or human acceptance is claimed. No staging,
commit or push was performed. Await human review.
