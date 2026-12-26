# PHASE-05: Predictions and leaderboard

2026-12-26. Baseline: main/a081dec, initially clean. Human review pending.

## Implementation

M4 backend implemented with no new dependencies. Fan-only POST
`/api/matches/:id/predictions` accepts exactly innings, over and bucket. It returns
201, rejects invalid input with 400, missing identity with 401, non-fans with 403,
unknown matches with 404, and duplicate/closed/ineligible targets with 409.
Public GET `/api/matches/:id/leaderboard` returns cycleId, committed sequence version
and ranked public fan IDs/names with points and settled prediction statistics.
No emails, hashes or tokens are exposed. Existing routes and ball frames are unchanged.

Submission and advancement share the match-row lock. Only the next unstarted over
of the active innings is eligible, including while its predecessor is in progress.
First-over picks can initialize a cycle/innings without producing a delivery.
The first physical delivery locks its over, including wides/no-balls.

Settlements use persisted team runs including extras in the scoring transaction:
exact bucket 10, either adjacent bucket 3, distant bucket 0. The approved brief
selects symmetric adjacency; the official phrase "next one" remains ambiguous
without separate evaluator confirmation. Full six-legal-ball overs settle normally.
Partial final overs and all other unstarted picks for a completed innings are void
with zero points. Pending-only updates and immutable awards prevent double scoring.

Rankings aggregate settled choices for the latest cycle, points descending then
UUID ascending; tied scores receive deterministic sequential ranks. Old awards
persist but do not carry into a new cycle. Clients fetch the leaderboard initially,
on reconnect/cycle change and after overComplete/inningsComplete ball frames.
Awards are committed before those existing frames become visible. This phase
provides the ball-triggered REST refresh strategy, not a new frontend leaderboard UI.

## Migration and verification

Additive migration `202612260002_predictions` adds Prediction and its status enum,
foreign keys, unique fan/cycle/innings/over identity, settlement index and checks.
Previous migrations and data remain intact. It was applied to krikpulse_test_auth
first. Unique test fixtures were cleaned up only within that isolated database.

- Docker PostgreSQL/Redis healthy; three baseline migrations current.
- Preflight free C/D/E: 5.54 / 43.93 / 79.77 GiB.
- Targeted prediction tests: 13/13 passed (8.86 seconds).
- Final regression: 158/158 passed in nine files (16.91 seconds), retaining all
  145 previous cases, including native WebSocket/recovery compatibility.
- The initial regression exposed four existing fixtures assuming an immediate
  due tick. They now explicitly make only their owned fixtures due using the
  existing helper. Affected cricket tests passed 18/18 before the successful
  regression. Production scheduling/cadence was not accelerated.
- No PHASE-04 load rerun, dependency reinstall or historical verification replay.

Final checks passed: lint; 14/14 typecheck tasks; 9/9 production build tasks;
Prisma validation; repository formatting; git diff --check; internal links and
the 122-file redacted secret/artifact scan. The only credential matches were the
unchanged, explicitly local-only .env.example database placeholders. No generated
or large artifacts are candidates. One formatting discrepancy was corrected.

After isolated validation, the additive migration was applied to the normal
database; four migrations are current. Before/after fingerprints of existing
cricket records matched (including all 28 normal-database balls); user count was
unchanged. No resets, environment-secret edits or unrelated cleanup occurred.
Final free C/D/E: 5.52 / 43.85 / 79.77 GiB. Git index remains empty.

**GO for human review of the PHASE-05 backend**, not deployment acceptance.

## Human check and limitations

Use the existing isolated API/worker launch instructions in the
[PHASE-04 report](phase-04-report.md#human-verification). With a valid fan bearer
token in a local TOKEN variable, choose the eligible innings/over from persisted
match/ball state; the following numbers are request examples, not runtime data:

```bat
curl http://localhost:4000/api/matches/demo/leaderboard
curl -X POST http://localhost:4000/api/matches/demo/predictions -H "Authorization: Bearer %TOKEN%" -H "Content-Type: application/json" -d "{\"innings\":1,\"over\":2,\"bucket\":\"6-10\"}"
```

Check 201 for an eligible choice, 409 on duplicate/late submission and 403 for
admin. Refresh the leaderboard after the over completes and compare the award
with persisted over runs. Do not share token output. No new human result is claimed.

The official POST has no cycle token: an identical delayed request is interpreted
against the active cycle at processing time. No lifetime aggregation, paging,
new leaderboard frame, full frontend, deployed capacity or hosted CI acceptance
is claimed. Later phases, including PHASE-06, are unimplemented.

Changed files comprise contracts; prediction persistence/settlement and shared
innings preparation; match routes; schema/migration; prediction tests and existing
cricket fixture timing; architecture, rules, API/data model, requirements, roadmap,
AI log and this report. No Git stage/commit/push or environment-file change.
