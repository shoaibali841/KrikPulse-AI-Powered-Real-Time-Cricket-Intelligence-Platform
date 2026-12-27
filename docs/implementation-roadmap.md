# Proposed implementation gates

PHASE-05 implements P/R, persistent predictions and transactionally settled awards,
with ball-triggered leaderboard refresh. The PHASE-06 brief reports PHASE-01–05
committed/pushed, hosted CI passed and PHASE-05 human verification passed.
PHASE-06 implements backend chat, moderation, grounded commentary and Q&A;
see [PHASE-06](phase-06-report.md) for measured checks and pending real-provider
verification. G2 is deferred to protect mandatory scope. PHASE-07 implements the responsive match centre and fan integrations; REVIEW-07
browser/accessibility acceptance is pending. See [the report](phase-07-report.md).
The supplied brief reports PHASE-01 through PHASE-06 CI passed (workflow #7).
PHASE-08 deployment has not started.

Progress update, PHASE-04: the approved brief brings native hub and Redis G1
backend distribution into this phase. Local two-instance acceptance is recorded
in [the report](phase-04-report.md). PHASE-08 still owns deployment-scale validation
and optional features. PHASE-04 does not implement the full match-centre frontend.
The gate table below is the historical planning sequence, not an execution claim.

Only planning is approved here. Each phase below requires the preceding foundation and its listed inputs. Use [test cases](test-strategy.md) and the [contract register](api-contract.md). Prefer mandatory work before G2, G1 and bonuses. Track real progress across five distinct eligible days starting with reviewed foundation work. Confirm eligible dates immediately. Never fabricate or backdate commits. Keep each proposed subject tied to actual reviewed changes.

| Phase and scope                            | Dependencies and deliverables                                                                                                     | Exit tests                                                           | Manual check and risk control                                                                     | Proposed commit                                           |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| PHASE-02 Database, authentication and RBAC | Reviewed data model, token policy, Prisma advisory review. User migration, client lifecycle, password hashing, S L and role guard | M1 tests with protected test boundary, rollback and duplicate signup | Login as fan, verify privileged provisioning is isolated. Defer X behavior to 03                  | feat: persist users and enforce bearer roles              |
| PHASE-03 Engine and simulator              | 02, approved rules and seeds. Persistent cycles, tick, outbox, M D X and score                                                    | SIM M2 plus real X RBAC, concurrency and cadence                     | Observe two cycles and restart. Reconcile every ball against storage                              | feat: persist sequenced demo deliveries and scores        |
| PHASE-04 Native hub                        | 03 durable cursor. W, client reducer and reconnect                                                                                | M3 handoff races and single-hub load                                 | Disconnect phone, verify ordered suffix. Bound queues                                             | feat: replay committed balls before live delivery         |
| PHASE-05 Predictions                       | 02-04, confirmed scoring and windows. P R settlement and live ranks                                                               | M4 race and idempotence cases                                        | Submit from two tabs across first delivery. Inspect unique award                                  | feat: lock predictions and publish settled standings      |
| PHASE-06 AI and chat                       | 03-05, provider budget and privacy decisions. C Q moderation, chat, commentary, then G2 summary                                   | M5 M6 G2, injection, outage and coverage tests                       | Verify real lines, refusal, blocked message and three highlights. Separate queues                 | feat: ground match AI and moderate live chat              |
| PHASE-07 Responsive product                | 02-06 contracts. Mobile scorecard, feed, fan workflows, accessible status and recovery                                            | M7 and all mandatory journeys                                        | Phone, keyboard and screen reader walkthrough. Avoid announcing every update at once              | feat: deliver accessible mobile match centre              |
| PHASE-08 Scale and optional features       | Stable mandatory paths, two deployed hubs and Redis. Verify G1 then optional B1-B3                                                | Split load, failover and device tests                                | Compare both hubs, offline reload, push and voice with consent. Defer unstable bonuses            | feat: coordinate hubs and verify cross-instance recovery  |
| PHASE-09 Release                           | All mandatory gates. Harden deployment, CI, security review, documentation and evidence                                           | Full suite and repeated deployed 50-client test                      | Complete [checklist](submission-checklist.md), confirm links and rollback before human submission | chore: verify deployment and document submission evidence |

Outstanding from PHASE-01A: development dependency effect@3.20.0 via Prisma, GHSA-7589-6fvf-x4pw, reported patched range >=3.22.1. Evaluate a compatible Prisma release or isolated override with migration, validation and audit checks before adopting it. No change in this phase. Confirm deployment capacity early, including always-on worker, TLS, persistent storage, backups, provider funding and monitoring.
