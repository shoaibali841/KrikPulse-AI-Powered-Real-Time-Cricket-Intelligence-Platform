# Cricket, simulation and predictions

## Official constraints

Self-built always-live `demo` loops forever with at least one delivery every 3 seconds. Persist every delivery with seq. Show runs, wickets, legal-ball overs and run rate correct to the ball. M4 requires a next-over bucket before each over, locked at its start, one per fan per over, scored afterwards with a live leaderboard. Official wording is "10 for the right bucket, 3 for the next one."

## Implemented PHASE-03 subset

Two fictional teams of eleven play two innings, 20 overs each by default. The
persisted match quota is centrally defined as 120 legal deliveries; isolated tests
use six. Five distinct bowlers rotate by over, giving at most four overs each in
the default format. The home team bats first in each cycle; no toss is simulated.

Supported outcomes are bat runs 0/1/2/3/4/6; a one-run wide; no-ball penalty plus
0/1/2/3/4/6 bat runs; legal byes or leg-byes 1–4; and a zero-run bowled/caught
dismissal on an ordinary legal ball. Wides/no-balls never consume a legal ball.
No-ball grants a free hit carried through illegal deliveries; the sampler excludes
wickets until that legal free hit is consumed. Four/six outcomes are boundaries;
one/two/three are completed running. Odd running swaps strike; a completed over
swaps ends too. Caught/bowled bring the next batter to the striker's end.

This deliberately narrower subset supersedes the proposed dismissal list below:
no run-out, stumping, no-ball byes, additional wide runs, overthrows, penalty runs,
retirements, substitutions, dead-ball corrections, DLS, super over, or full official
playing-conditions enforcement. No cumulative batter/bowler statistics are stored;
events retain participant IDs and credited bat runs/extras for later derivation.
It is a valid simulation subset, not a claim to implement all cricket laws.

The engine stops at quota, ten wickets, or target. The winning boundary receives
its full allowance; ordinary running stops at the needed run, and a winning
no-ball penalty stops further bat-run credit. `outcome` retains the sampled input;
`batRuns`, `runs`, `extras` and `scoreAfter` record the credited result. Equal final
totals are a tie. Otherwise the result records the defending run margin or chasing
wicket margin. Run rate is unavailable (`null`) at zero legal balls.

Every physical delivery has a distinct public sequence. Over and ball-in-over
labels describe legal positions and can repeat after illegal deliveries. The
first physical delivery, even a wide/no-ball, creates the persisted over with
`firstSeq`. A partial final over is not marked six-ball complete.

## Original blueprint and deferred extensions

Assume two teams of eleven, one innings each, 20 six-legal-ball overs per side. Use integer legal count L. Display floor(L/6) followed by a dot and L mod 6. Run rate is 6 times total runs divided by L, unavailable at zero. Round only for display. Store delivery order independently. Sum bat runs plus disjoint extras. Attribute only bat runs to batter totals. Model strike by completed crossings and end changes after overs.

- Wide adds one plus further wide runs, no legal ball. No-ball takes precedence, adds one plus bat runs or applicable byes/leg-byes, no legal ball. Byes and leg-byes alone count as legal balls. Do not double-count boundaries or penalties.
- Count valid dismissals only. Start with bowled, caught and run-out on ordinary balls, run-out or stumped on wides, run-out only in the simulated no-ball/free-hit subset. Carry free hit until a legal delivery. Validate batter, dismissal, runs and next striker together. Exclude unsupported outcomes from generation. Review overthrow, retirement, penalty, crossing and dismissal exceptions before expanding.
- End at quota, ten wickets or successful chase, including winning extras. Chase target is first score plus one. Equal completed totals give a tie under this proposal. No rain adjustments or super over assumed. Persist final state before starting the next innings or cycle.

## Durable simulator

PHASE-03 implements locked PostgreSQL advancement and immutable ball history as
described in [ADR-006](decisions/ADR-006.md). The following original blueprint also
mentions future prediction windows and outbox work; neither is implemented yet.

Seed teams and rosters idempotently. Keep stable match id `demo` and separate cycle identity. Schedule below three seconds with measured headroom including transitions. Track actual commit gaps, alert on breaches, never backdate events. No AI wait. For every tick lock the match row, verify due time and expected cycle/seq against persisted state, reject stale jobs, derive the next event, allocate lastSeq + 1, close the prediction window on the first delivery, append the ball, update projections and next due time and insert outbox work in one transaction. Unique (matchId,seq) and expected predecessor protect retries. On restart read the committed head, rebuild from ordered events if needed, resume overdue work once. Never reset seq when opening another cycle. Multiple workers must recheck the same locked state. Record downtime honestly.

## Prediction lifecycle and open decisions

Use ordered buckets `0-5`, `6-10`, `11+` on team runs including extras. **Assumption awaiting confirmation**: exact 10, adjacent in either direction 3, non-adjacent 0. Confirm whether "next" instead means only the higher bucket.

1. Propose one-based innings and over numbers. Open the next window on previous over completion, including a window before the first ball. Keep transitions within cadence. Confirm whether earlier submissions during the preceding over are allowed.
2. POST P derives fan from bearer. Lock match then target over in simulator order. Verify active cycle, target and open state under lock. Optionally accept an expected cycle header for stale clients. Without it identical delayed requests across cycles cannot be distinguished. Confirm policy. Reject closed targets with 409. Treat first delivery including an illegal ball as start, pending confirmation.
3. Enforce unique (fanId,overId) where overId resolves cycle, innings and over. Reject edits and duplicates. On completion persist a settlement task atomically. Compute bucket from committed deliveries. Insert one settlement per prediction with conflict protection. Publish a new ranking version after commit.
4. Sum points by fan for current cycle, order descending with stable user ID tie-break proposed. Refresh via R and leaderboard frames. Confirm reset versus lifetime aggregation and tie rules. Propose voiding incomplete overs with no points if innings ends early. Preserve full sixth-ball settlement. Confirm before implementation.

## PHASE-05 adopted prediction rules

The approved PHASE-05 brief specifies adjacent scoring: exact bucket 10, either
adjacent bucket 3, other bucket 0. This resolves the implementation choice in the
earlier proposal; the official phrase "next one" is still ambiguous and has not
received a separate evaluator interpretation. Buckets use team runs including
all extras. Predictions open for the next unstarted over during the preceding
over, and before the first ball; only the current innings is eligible. The first
physical delivery, including a wide/no-ball, closes the target window.

A full six-legal-ball over settles normally, even if innings ends on that delivery.
An innings-ending partial over is void (zero points), not guessed/scored as a full
over. All other pending picks for that completed innings, including an unstarted
next over, are voided in the same transaction. Latest-cycle rankings reset when a
new cycle opens; historical awards persist. The required request has no cycle ID,
so delayed requests resolve against the active cycle. These policies are documented
choices, not additional official competition wording.
