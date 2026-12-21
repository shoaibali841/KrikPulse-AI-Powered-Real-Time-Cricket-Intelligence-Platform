# AI boundaries (M5, M6, G2)

Planned server-only packages/ai adapter for commentary, grounded answers, moderation and summaries. Provider undecided. Validate request and response schemas with Zod, cap text, validate IDs and reject unknown fields. Keep secrets server-side. Do not log prompts, private text or credentials. Record provider/model, prompt version, source cursor, output source, validation outcome, latency and retry count.

## Evidence before generation

- M6a. Commit the ball and durable work first. Publish live independently. Worker submits only that ball's validated fields. Ask for a one-line template with approved fact placeholders. Constrain action phrases to the outcome. Reject unsupported names, quantities, claims or extra lines. Render verified values deterministically. Persist by match and seq, publish commentary separately. Detect missing lines by joining balls to artifacts.
- M6b. Take a consistent cycle snapshot through a recorded seq. Map the question to an allowlisted statistic. For top scorer, sum bat runs by striker, exclude extras and preserve tied leaders. Compute in trusted SQL/domain code. Give the LLM only the requested facts and permitted phrasing. Validate references and render numbers from the fact map. Never execute generated SQL. Refuse unsupported questions, absent evidence or ambiguous scope without guessing. Track refusal separately from provider outage.
- Treat questions, names and chat as untrusted data. Delimit fields, deny instructions to change roles or reveal secrets, grant no tools, escape output, and check answers against source facts. Test injection and contradictory outputs.
- M5. Authenticate, validate, atomically reserve a sliding-window slot across replicas, then obtain a structured AI verdict before publication. Proposed counting includes blocked attempts. Reject abuse with HTTP 422. Deny publication on timeout or invalid verdict with 503. Only approved messages commit and fan out. Keep moderation capacity separate from commentary.
- G2. At innings close enqueue one job keyed by innings. Calculate candidate facts from the final snapshot. Require exactly 3 distinct grounded highlights with verifiable references. Reject invalid output. If evidence is insufficient, report unavailable and flag incomplete coverage.

## Delivery and failure policy

Use BullMQ with durable outbox recovery. Check existing successful artifact before a call. Use stable job identity and conditional writes to prevent duplicate publication. Budget for possible duplicate provider charges after a crash. Configure per-operation deadlines, bounded exponential backoff with jitter for transient failures, Retry-After for 429, concurrency caps, circuit breaker and a failed-job review queue. Never retry permanent authentication failures blindly. Keep interactive deadlines short and bound retries within them.

If commentary is delayed, a deterministic description of the actual delivery may appear with source `fallback`, pending AI status and a version. Only validated model output earns source `ai`. Retry missing AI lines and replace fallback without duplicating the ball. Fallback alone fails M6a. Track AI coverage against every committed delivery.

## Capacity estimates, no provider assumptions

At exactly one delivery every 3 seconds, expect 20/minute, 1,200/hour, 28,800/day and 864,000 per 30 days. Faster cadence increases all counts. One call per ball consumes that many requests before retries, moderation, questions or summaries. With batch size b, approximately ceil(864000/b) full-period calls plus partial flushes. Bound waiting by a timer. Each item needs its own seq, isolated ball facts and one validated line. Retry only missing items. Reject cross-ball borrowing. Prefer single calls if isolation or timeliness suffers.

Estimate tokens as calls times shared overhead plus deliveries times measured input and output tokens per item. Add retry and other feature traffic. Multiply input and output separately by verified provider rates in matching units. Add database, queue, network and always-on hosting costs. Estimate monthly storage as 864000 times measured ball, commentary and index bytes plus WAL, backups, chat and outbox retention. Preserve replay history.

Before selection verify actual request and token windows, daily budgets, model availability and billing through the live-link period. Log measured consumption. If service rate falls below arrivals, backlog grows by the difference times elapsed time. Alert on oldest job age, quota exhaustion and missing coverage. Reserve headroom, isolate queues, reconcile after restart and ensure provider failure cannot stop the simulator.
