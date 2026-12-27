# AI boundaries (PHASE-06: M5, M6)

The server-only packages/ai adapter calls Gemini generateContent over HTTPS using
native fetch and existing Zod. No SDK, BullMQ or other dependency was added.
No live provider request has been verified: ordinary tests use controlled doubles.
The API and worker each have an independent bounded provider concurrency budget.

## Grounding and moderation

Commentary sends only sentences derived from the validated persisted ball event.
Gemini selects up to three fact IDs; server code composes the corresponding
sentences. This is constrained AI selection, not unrestricted generated prose.
Every number and event claim originates in stored facts. Unknown/duplicate IDs,
invalid JSON and invalid response shapes are rejected. Source `ai` means a valid
provider selection; source `fallback` means deterministic delivery/score sentences
after provider failure. Fallback alone does not satisfy AI coverage acceptance.

Q&A reads a repeatable-read snapshot of the requested match's latest cycle:
teams, innings scores, target, calculated run rate, persisted result and the top
batter by summed bat runs (extras excluded; ties ordered by player UUID).
It supplies this bounded fact map and the untrusted question to Gemini, with no
tools, generated SQL, history from other matches or credentials in the prompt.
Selected fact IDs are checked against the map. An empty selection returns an
explicit unavailable answer; provider/schema failures return safe HTTP 503.
This guarantees factual output, not that every model selection answers the user's
intent. Real-provider relevance, refusals and injection robustness need evaluation.

Chat normalizes NFKC/whitespace and bounds text at 500 characters, authenticates
the current fan role, then reserves a shared Redis sliding-window slot. The limit
is five attempts per ten seconds per user across matches and API instances;
blocked and failed attempts count. Redis failure denies submission with 503.
A strict AI boolean verdict must approve before any message/outbox commit.
Abuse returns 422; timeout, invalid verdict or quota failure returns 503.
No rule silently substitutes for AI moderation. AI moderation remains fallible;
prompt-only resistance must not be treated as a safety certification.

## Durable processing and limits

Ball defaults create pending commentary work in the scoring transaction. A
separate worker loop claims at most AI_CONCURRENCY due rows with SKIP LOCKED,
expiring UUID leases and fenced completion. Generation holds no scoring locks.
Commentary persists once per match/ballSeq. Fallback is immediately retrievable,
then retries with capped exponential delay until validated AI output succeeds.
Retries do not duplicate fallback events. Crashes may repeat provider charges,
but stale workers cannot overwrite records after another worker claims the lease.

The adapter bounds request time, output tokens/bytes, retries and concurrency;
429/network/5xx failures receive bounded retries, permanent HTTP failures fail
the current call. The durable loop retains pending work on all provider failures.
It uses fixed capped backoff rather than provider Retry-After or a circuit breaker.
No in-memory unbounded request/job queue exists. Durable backlog and MatchUpdate
history can still grow during sustained outages; retention, quota monitoring,
oldest-job alerts and capacity testing are deployment work. Defaults process at
most two claims per one-second poll, each with its own provider call.

Configure keys/model and operational settings as listed in
[the phase report](phase-06-report.md#provider-configuration). Keep shutdown deadlines
above configured provider retries plus database work, and leases above the provider
retry budget. Credentials travel only in the HTTPS header, never URL/query/logs.
Provider errors and raw responses are not logged or returned. Saved text is plain
text: future frontend code must render it as text, never trusted HTML.

G2 innings summaries are deferred: three-highlight generation and coverage need
separate validation beyond the mandatory per-ball pipeline. No summary behavior,
real-provider capacity, moderation accuracy or hosted PHASE-06 CI is claimed.
