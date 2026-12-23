# Krikbuzz Live contract register

H, S and L are implemented. `GET /api/auth/me` adds a protected current-user lookup
returning `{id,email,name,role}`. See [authentication](authentication.md) for validation,
status codes, JWT policy and limits. Keys are internal references. The official
columns preserve the supplied contract. A dash means unspecified. Use
`Authorization: Bearer <token>` on protected HTTP calls. Only the admin restriction
on X is explicitly prescribed per route. Keep evaluator paths and JSON fields unchanged.

| Key | Exact method and path                    | Official input                          | Official output or rule                                    |
| --- | ---------------------------------------- | --------------------------------------- | ---------------------------------------------------------- |
| H   | `GET /api/health`                        | -                                       | 200 exactly `{"status":"ok"}`                              |
| S   | `POST /api/auth/signup`                  | `{email,password,name}`                 | `{token,user}`                                             |
| L   | `POST /api/auth/login`                   | `{email,password}`                      | `{token,user}`                                             |
| M   | `GET /api/matches`                       | -                                       | -                                                          |
| D   | `GET /api/matches/:id/balls?since=<seq>` | id, since                               | `{"balls":[...]}` every ball strictly after since          |
| W   | `/ws?matchId=<id>&since=<seq>`           | WebSocket upgrade, matchId and since    | JSON `{"type":"ball","seq":<integer>}` with increasing seq |
| P   | `POST /api/matches/:id/predictions`      | `{"innings":1,"over":1,"bucket":"0-5"}` | Only `0-5`, `6-10`, `11+`. Numbers are illustrative        |
| R   | `GET /api/matches/:id/leaderboard`       | id                                      | -                                                          |
| C   | `POST /api/matches/:id/chat`             | `{"text":"..."}`                        | 5 messages per 10 seconds. AI blocks abuse with 422        |
| Q   | `POST /api/matches/:id/ask`              | `{"question":"..."}`                    | `{"answer":"..."}`                                         |
| X   | `POST /api/matches/:id/simulate`         | id                                      | Admin only                                                 |

## Proposed behavior and contract tests

H remains unchanged. S and L describe implemented behavior; other feature responses
remain proposals. Use JSON, validate server-side, reject unknown write fields,
require an existing match for id, and validate a single nonnegative safe integer cursor.
Return 400 for invalid input, 401 for missing/invalid bearer, 403 for wrong role,
404 for unknown resources, 503 for unavailable dependencies. Authenticated identity
comes from the server. Proposed optional Idempotency-Key binds actor, operation and
payload to a stored result. Reject changed payload on reuse with 409. No extra
required evaluator fields.

| Key | Access and validation                                                                    | Response design                                               | Retry and acceptance cases                                                                                                       |
| --- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| H   | Public, no body                                                                          | Exact above, no additions                                     | Repeat GET, assert exact JSON and no secret fields                                                                               |
| S   | Public, normalize email, bound name/password, reject role field                          | 201 token string and user {id,email,name,role}, default fan   | Race same email, one account, duplicate 409. No hash returned                                                                    |
| L   | Public, valid email and nonempty password                                                | 200 same safe shape as S                                      | New token possible per login. Wrong or unknown credentials give same 401                                                         |
| M   | Public, no input                                                                         | 200 {matches:[{id,cycleId,status,score,lastSeq}]}             | Safe read. Assert demo and consistent score cursor                                                                               |
| D   | Public, since as above                                                                   | 200 balls using W schema                                      | Repeat from same cursor includes same committed prefix. Ascending, no gaps or truncation. At head return empty, ahead reject 400 |
| W   | Public read, validate browser Origin when present, allow native evaluator                | 101 then [frames](websocket-protocol.md)                      | Reject invalid upgrade before 101. Reconnect during writes and compare to D                                                      |
| P   | Fan bearer, positive integer innings and over, exact bucket, open target only            | 201 {prediction:{id,cycleId,innings,over,bucket}}             | One row per fan and over. Race lock or duplicate gives 409. Test all buckets and stale cycle                                     |
| R   | Public, current cycle                                                                    | 200 {cycleId,version,entries:[{rank,userId,name,points}]}     | Safe repeat. Compare settled totals and live versions                                                                            |
| C   | Fan bearer, bounded nonblank text, atomic sliding window per fan across matches proposed | 201 {message:{id,userId,text,createdAt}}                      | Optional key prevents duplicate post. Sixth within window 429, abuse 422, unavailable moderation 503. No blocked broadcast       |
| Q   | Fan bearer, bounded nonblank question                                                    | 200 answer string including explicit refusal when unsupported | Read-only but may incur repeated cost. Test factual, unknown, injection and provider timeout 503                                 |
| X   | Admin bearer, no body proposed                                                           | 202 {matchId,status}                                          | Ensure simulator running idempotently. Reject fan 403. Repeated starts cannot fork producers                                     |

Existing JSON errors use `{error:{code,message,requestId}}` and X-Request-Id. Unknown route 404 NOT_FOUND, malformed JSON 400 INVALID_JSON, body above 16 KiB 413 PAYLOAD_TOO_LARGE, unexpected failure 500 INTERNAL_ERROR. Preserve this shape. Confirm protected route policy, token lifetime, length limits, simulation semantics and future-cursor handling with evaluators. D must deliver the full suffix even if internally fetched in pages.
