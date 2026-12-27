# Krikbuzz Live contract register

H, S, L, M, D, W, P, R, C, Q and X are implemented. `GET /api/auth/me` adds a protected current-user lookup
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

## Behavior and contract tests

### PHASE-03 match contracts

M returns `{matches:[...]}`. Each persistent match has `id`, `simulated:true`,
`cycleId` (UUID or null before the first ball), `cycleNumber`, `status` (`waiting`
before the first cycle, otherwise `live`), `innings` (1/2/null), two `{id,name}`
teams, `battingTeamId`, `score`, `target`, `lastSeq` and `lastResult`.
Score is `{runs,wickets,legalBalls,overs,runRate}`; score/target/result can be null.
`live` identifies the continuous match lifecycle, not a worker health guarantee;
clients should inspect latest delivery timestamps for freshness. The completed
innings/cycle stays visible until the next normal tick opens its successor.

D defaults omitted since to zero. It accepts one canonical nonnegative safe
integer (no signs, fractions, exponent notation, repeated values or leading zeros).
Unknown query fields are rejected. Ahead-of-head is 400; unknown match is 404;
head returns `{balls:[]}`. A repeatable-read snapshot returns every ball strictly
after since through its committed head in ascending order, without a limit.
Large full-history responses are an operational memory risk, not silently truncated.

The shared `ballEventSchema` defines each event: `type:"ball"`, `matchId`, `seq`,
`cycleId`, `inningsId`, `innings`, `overId`, `over`, `ballInOver`,
`physicalDelivery`, `firstOfOver`, `legal`, `outcome`, `batRuns`, `runs`, `extras`,
`wicket`, `strikerId`, `nonStrikerId`, `bowlerId`, `overComplete`,
`inningsComplete`, `scoreAfter`, and ISO `recordedAt`. Extras have `wides`,
`noBalls`, `byes`, `legByes`. Wicket is null or `{kind,playerId}`. The stable
delivery identity is `(matchId,seq)`, never its over/ball label. Timestamps are
database recording times within transactions that subsequently committed.

X uses the existing bearer middleware and current database admin role. No bearer
is 401, fan is 403, unknown match 404, invalid body/query 400. No body or `{}` is
accepted. Success is 202 `{matchId,status:"running"}`. It uses the same due-time
checked transaction as the worker; repeated calls cannot force early balls or
fork loops. It ensures due advancement, not an OS process launch. Run the worker
service separately for continuous demo production. No stop/reset endpoint exists.
Unexpected persistence failures retain the existing generic 500 error envelope.

Example public reads (local test ports):

```bat
curl.exe -fsS http://localhost:4100/api/matches
curl.exe -fsS "http://localhost:4100/api/matches/demo/balls?since=0"
```

Use an actual admin bearer in a private API client for X. Do not paste bearer
tokens into reports or shell history shared with others.

### Remaining proposed behavior

H remains unchanged. Phase-specific sections below supersede the original response
proposals in this table. Use JSON, validate server-side, reject unknown write fields,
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

## PHASE-05 prediction and leaderboard behavior

POST P requires a current fan role; missing/invalid token gives 401 and admin gives 403. Strict JSON is exactly {innings,over,bucket}, with integer innings 1–2, over
1–20 and bucket 0-5/6-10/11+. Invalid input/query gives 400 INVALID_REQUEST; unknown
match gives 404 MATCH_NOT_FOUND. Duplicate/closed/ineligible targets give 409
PREDICTION_CONFLICT. Success is 201 {prediction:{id,cycleId,innings,over,bucket}}.

The server resolves the current cycle under the match lock. Eligible means only
the immediately next unstarted over in the active innings, including during the
preceding over. No future innings or more distant over. First physical delivery
locks that over. First-over submission may initialize the next cycle/innings.
Because the official request has no cycle token, identical delayed requests across
cycles cannot be distinguished: the active cycle at processing time governs.

GET R is public, no query parameters, Cache-Control: no-store. Response:
{cycleId,version,entries:[{userId,name,rank,points,predictions,correct,adjacent,incorrect}]}.
cycleId is null before a cycle exists; version is the committed match lastSeq.
Only settled choices contribute; void/pending choices are excluded. Points sort
descending, UUID ascending; ranks are sequential positions, including tied scores.
Only public ID/display name is returned, never email/hash/token. A completed cycle
remains visible until the next cycle opens; historical awards remain stored.

Live refresh strategy: fetch R initially, after reconnect, on cycleId change and
after a ball with overComplete or inningsComplete. Settlement commits with that
ball, so a subsequent R read includes its award. Coalesce concurrent fetches and
discard older responses using (cycleId,version). The flat ball protocol is unchanged;
no extra leaderboard frame or full frontend UI is implemented in this phase.

## PHASE-06 chat and AI

POST C accepts exactly {text}; POST Q exactly {question}. Both require a current
fan role (401 without valid identity, 403 for admin), normalized nonempty text of
at most 500 characters, no query parameters and an existing match (404). Invalid
input gives 400 INVALID_REQUEST. Chat success is 201 {message}; Q success is 200
{answer}. Chat verdict rejection is 422 CHAT_REJECTED, unavailable moderation is
503 MODERATION_UNAVAILABLE. On Q provider failure, recognized current-match stat
questions return 200 with a labelled deterministic answer; other provider failures
retain 503 AI_UNAVAILABLE. The response shape remains exactly {answer}.

Shared Redis limits five chat attempts per ten seconds per fan across matches,
including rejected/provider-failed attempts. Exceeded limits give 429 RATE_LIMITED;
Redis failure gives 503 SOCIAL_UNAVAILABLE. Q uses separate configurable limits
(default five attempts per minute). Chat retry has no idempotency key: retrying a
committed request after a lost HTTP response can create a second message.

Public GET /api/matches/:id/chat returns {messages:[...]}; public GET
/api/matches/:id/commentary returns {commentary:[...]}. Both accept no query and
return Cache-Control: no-store, bounded by SOCIAL_HISTORY_LIMIT (default 50). Chat
returns the latest entries in ascending createdAt/id order; commentary uses ballSeq.
Message DTO: {id,matchId,userId,name,text,createdAt}. Commentary DTO:
{matchId,ballSeq,text,source,updatedAt}, with source ai or fallback and ISO timestamps.
No emails, credentials or private account fields appear. Render text as plain text.

Q answers use only current-cycle stored facts. Unsupported questions receive
"That information is unavailable in the stored match facts." Gemini selects
verified fact IDs and server code renders their sentences; free-form model prose
is never returned. PHASE-08B labels successful selections "AI-selected answer: "
and supported deterministic outage answers "Grounded fallback (not AI): ".
Fallback recognizes whole questions about top scorer, current score, run rate,
target and result; missing facts explicitly refuse. It does not guess answers for
unsupported or other-match questions. Commentary uses the same constrained
selection when background AI is explicitly enabled; grounded fallback continues
when it is disabled to reserve quota for interactive requests.
See [AI boundaries](ai-architecture.md) and [realtime integration](websocket-protocol.md#phase-06-supplemental-events).
