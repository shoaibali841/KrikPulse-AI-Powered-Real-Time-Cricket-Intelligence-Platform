# REVIEW-02A — manual authentication acceptance preparation

Date: 2026-12-23, Asia/Calcutta.

The user confirmed human review of the CODEX-02 implementation report and
authentication documentation. This does not imply completed browser acceptance,
hosted CI, or production approval. CODEX-03 remains out of scope.

## Focused review results

Reviewed all 33 modified tracked files and 17 untracked files present at the start,
including the preserved README, layout metadata, landing-page title and GIT-01B
AI-log changes. Branding remains “AI-Powered Real-Time Cricket Intelligence
Platform” with the existing tagline and updated repository link.

No blocking authentication defect was identified in this source review:

- No hardcoded application accounts, signing secrets or access tokens. Local-only
  Compose examples and isolated CI/test credentials are explicitly scoped examples.
- Responses select only public user fields. Logs exclude request bodies, headers,
  passwords, hashes and tokens. No configured JWT/admin/AI secret value was found
  in tracked or unignored files during an exact-value check; values were not printed.
- jose verifies signatures with pinned HS256, issuer/audience, expiry, issued-at,
  JWT type and UUID subject. Browser claim decoding only controls session display.
- Strict signup input rejects role fields and always persists fan. Authorization
  reloads the current database user and enforces 401/403 on the server.
- Prisma writes are parameterized. The initial migration creates the auth schema;
  no destructive runtime operations or runtime mock persistence were found.
- Tests require an explicit test URL and test mode, reject the normal database
  name and query overrides, use unique fixture identities and delete only their
  own fixtures. No tests or cleanup operations were run during this review.
- `.env` variants, generated Prisma files, dist, .next, logs and verification
  artifacts are ignored. `.env.example` remains intentionally tracked. No tracked
  files matched ignore rules, and no unignored key/certificate/dump files were found.
  These checks describe present files; they are not a guarantee against future
  accidental secret additions.
- Overrides are parent-scoped: `@prisma/config>effect: 3.22.1` and
  `prisma>mysql2: 3.25.0`. The lockfile resolves those versions. Rationale and the
  previous audit/compatibility evidence are in `docs/dependencies.md` and the
  CODEX-02 report. No fresh audit or dependency installation was needed here.

The existing README's single Ctrl+C instruction is not sufficient evidence of
shutdown. Use the process checks below, given the recorded Windows terminal issue.

## Environment readiness

PostgreSQL and Redis were already healthy on localhost ports 5433 and 6380.
A read-only Prisma connection confirmed `current_database() = krikpulse_test_auth`
and the applied `202612230001_auth` migration. Redis returned PONG. Auth configuration
validated without disclosure. The saved `.env` was compared before/after readiness
checks and was unchanged. No database, account or other data was created or deleted.

Apps are left stopped for the human's CMD launch. Existing generated/shared build
artifacts are present; no regeneration, full tests or production build was repeated.
The temporary CMD environment mechanism was checked separately and preserved its
parent database setting.

## Exact Windows CMD launch commands

Open **Command Prompt (CMD)**, not PowerShell, and run these two lines. The long
Node command is one line. It validates the existing test URL, requires the exact
database name, then opens a nested CMD with process-only settings. It never prints
the connection string or signing secret and never edits `.env`. If it prints an
error instead of the readiness message, stop; do not run the launch commands.

```bat
cd /d D:\KrikPulse
node --input-type=module -e "import {spawnSync} from 'node:child_process';import {parseTestDatabaseEnv} from './packages/config/dist/index.js';try{process.loadEnvFile('.env');const c=parseTestDatabaseEnv({...process.env,NODE_ENV:'test'});if(new URL(c.DATABASE_URL).pathname!=='/krikpulse_test_auth')throw new Error();const env={...process.env,NODE_ENV:'development',DATABASE_URL:c.DATABASE_URL,API_PORT:'4100',PORT:'3100',WEB_ORIGIN:'http://localhost:3100',NEXT_PUBLIC_API_URL:'http://localhost:4100'};console.log('TEST shell ready: krikpulse_test_auth. Exit this shell after stopping the apps.');process.exitCode=spawnSync(process.env.ComSpec,['/d','/k'],{stdio:'inherit',env}).status??1;}catch{console.error('Test configuration unavailable; values withheld. Do not launch apps.');process.exitCode=1;}"
```

Inside the resulting **TEST shell**, run:

```bat
start "KrikPulse API - TEST DB" cmd /d /k "pnpm --filter @krikpulse/api dev"
start "KrikPulse Web - TEST DB" cmd /d /k "pnpm --filter @krikpulse/web dev"
start "KrikPulse Worker - TEST DB" cmd /d /k "pnpm --filter @krikpulse/worker dev"
```

All three windows inherit the temporary settings. The API uses the isolated
database. The worker inherits that target but remains idle and has no database
work in this phase. The frontend sends real auth requests to port 4100. No build
or migration command is included. Wait for API `server.started`, Next `Ready`, and
worker `worker.started` in `idle-foundation` mode. If a port is occupied, inspect
its owner rather than starting a second stack or changing only one side's URL.

| Service       | URL                              |
| ------------- | -------------------------------- |
| Frontend      | http://localhost:3100            |
| Signup        | http://localhost:3100/signup     |
| Login         | http://localhost:3100/login      |
| API           | http://localhost:4100            |
| Public health | http://localhost:4100/api/health |

Use localhost consistently so the configured browser origin matches. The worker
has no HTTP URL. Health can be checked from another CMD:

```bat
curl.exe -i -fsS http://localhost:4100/api/health
```

Expected: HTTP 200 with exactly `{"status":"ok"}`. Do not print authentication
responses into shared logs because successful responses contain bearer tokens.

## Short manual browser checklist

1. Open signup; use a unique disposable test email/name and your chosen test-only
   password. Check labels, Tab/Enter, focus, Show/Hide and a narrow mobile viewport.
2. Submit invalid email, blank name, short password and an over-72-byte multibyte
   password. Confirm validation feedback and no false signed-in state.
3. Sign up successfully; confirm the account name and logout navigation. Log out,
   retry the same signup, and confirm duplicate-email feedback.
4. Try wrong-password login, then the correct password with email case changed.
   Confirm generic invalid-credential feedback followed by successful login.
5. Navigate using app links; confirm the session survives. Reload, close/reopen
   the tab, and log out separately; confirm the session is cleared as documented.
6. Use browser offline mode to check the offline error, then reconnect and retry.
   Verify a loading/disabled state during a slow request. Wait for configured token
   expiry if reviewing expiry behavior (default 15 minutes).

Signup and login share 20 attempts per 15 minutes by default. If you reach 429,
wait for the window rather than flushing Redis or increasing limits for this check.
Do not use real personal credentials or clear test database records during review.
Record browser/version, viewport, passes/failures and any console errors without
copying passwords or tokens. There is no production admin-only feature page in
this phase; do not expect a simulator or test RBAC route in the real API.

## Shutdown checks and restoration

Press Ctrl+C in each of the three app windows. Confirm the API/worker shutdown
messages where delivered, then verify listeners from CMD:

```bat
netstat -ano -p tcp | findstr LISTENING | findstr /C:":3100 " /C:":4100 "
```

No output is expected. Because the worker has no port, also inspect the relevant
processes (this PowerShell command is invoked from CMD):

```bat
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and ($_.CommandLine -match 'krikpulse|src[\\/](server|index)\.ts|next dev') } | Select-Object ProcessId,ParentProcessId,CommandLine | Format-List"
```

Identify any remaining process by its command and parent and correlate it with the
three test windows. Never kill every node.exe process. If a verified test process
remains after interrupts, replace `12345` below with its actual PID:

```bat
tasklist /FI "PID eq 12345"
taskkill /PID 12345 /T /F
```

Forced cleanup is not proof of graceful shutdown. Recheck ports and processes.
Type `exit` in each stopped app window. Then, in the nested **TEST shell**, run:

```bat
exit
```

This returns to the original CMD with its original environment; `.env` and its
normal DATABASE_URL were never replaced. To resume normal development from that
original shell, after all test processes have stopped:

```bat
cd /d D:\KrikPulse
pnpm dev
```

Do not run this last command inside the TEST shell. No database reset, account
deletion or Docker teardown is needed to restore the configuration.

## Deferred deployment concerns

| Concern                  | Deferred work                                                                                                                       |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Trusted proxy            | Define trusted hops/networks and client identity; current trust proxy=false ignores forwarded IPs and shares quotas behind a proxy. |
| Redis automatic recovery | Current auth fails closed and needs API restart after Redis recovery; review bounded reconnect behavior for deployment.             |
| Session persistence      | Memory-only sessions intentionally end on reload; no refresh tokens or server-side per-token logout revocation.                     |
| bcrypt capacity          | Measure CPU/latency at the configured cost with real expected concurrency before sizing deployment.                                 |
| Linux shutdown           | Verify actual SIGTERM/SIGINT delivery, HTTP draining and database/Redis cleanup on the deployment host.                             |
| Hosted CI                | Obtain an actual workflow result after an explicitly authorized commit/push; local evidence is not hosted CI.                       |

## Git and storage snapshot

Before this review's documentation: 33 modified tracked files, 17 untracked files,
no staged changes. After adding this report: 33 modified tracked files and 18
untracked files; the AI usage log was already modified and receives a review entry.
`git diff --check` passed. No staging, commits or pushes occurred.

The repository contains one commit, `b6b99c8`,
`feat: establish KrikPulse foundation and competition requirements blueprint`.
Author and committer dates are both **2026-12-21 21:50:08 +05:30**
(2026-12-21 16:20:08 UTC). Uncommitted CODEX-02 work has no commit date.

Measured free space: C **6.44 GiB**, D **56.55 GiB**, E **91.46 GiB**.
No storage configuration changes were made.

**No blocker to beginning the manual browser checks was identified.** Full tests
and production builds were deliberately not repeated. Stop here and await the
human's browser results; do not mark M1 fully accepted or begin CODEX-03.
