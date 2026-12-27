# Proposed PostgreSQL model

The User model is implemented in PHASE-02; see [actual auth schema](authentication.md).
The table below is the original multi-phase blueprint. The implemented PHASE-03
schema and later phase differences are recorded at the end of this document;
PHASE-06 chat/commentary differences appear below; push remains planning only.
PK and unique keys imply indexes.
FK references target the named PK unless noted. Use stable IDs, UTC timestamps and
restricted deletes for historical references. Validate cross-row invariants in the
same transaction. Store facts once and rebuild projections from them.

| Entity and purpose               | PK and foreign keys                                                                           | Unique and lookup indexes                                                | Owner, atomic write and lifecycle                                                                                                                   |
| -------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| User identity                    | id                                                                                            | unique normalizedEmail                                                   | API signup inserts password hash and fan role together. Privileged provisioning separately audited. Disable without losing history                  |
| Match stream                     | id                                                                                            | nextDueAt                                                                | Worker seed once, lock for each tick. Retain durable sequence head and due time across cycles                                                       |
| Cycle contest                    | id, matchId, teamA/teamB to Team                                                              | unique matchId + ordinal, one active per match via partial unique index  | Worker rotates under match lock. Distinct teams. Preserve completed cycles                                                                          |
| Team side                        | id                                                                                            | unique seedKey                                                           | Database seed transaction upserts stable identities. Archive after use                                                                              |
| Player roster                    | id, teamId                                                                                    | unique teamId + seedKey                                                  | Same seed transaction. Keep historical roster IDs immutable                                                                                         |
| Innings batting turn             | id, cycleId, battingTeamId                                                                    | unique cycleId + number                                                  | Worker opens and finalizes under tick lock. Retain final cursor                                                                                     |
| Over prediction target           | id, inningsId                                                                                 | unique inningsId + number                                                | Worker opens, locks, completes or voids in tick                                                                                                     |
| Ball delivery fact               | (matchId,seq), matchId, overId, strikerId, nonStrikerId, bowlerId, optional dismissedPlayerId | PK supports suffix reads, index overId + seq and strikerId               | Engine validates participants and match ancestry. Worker appends outcome and extras in tick. Immutable replay source                                |
| Prediction fan choice            | id, fanId to User, overId                                                                     | unique fanId + overId, index overId                                      | API checks window and inserts in locked transaction. Retain immutable choice                                                                        |
| Settlement award                 | predictionId also FK                                                                          | PK ensures one award                                                     | Worker settles completed over in one transaction with publication intent. Retain points and rule version, record void separately from wrong answers |
| ChatMessage approved text        | id, matchId, userId                                                                           | index matchId + createdAt + id, unique userId + requestKey when supplied | API commits approved text and outbox together. Apply reviewed retention and redaction policy                                                        |
| Commentary line                  | (matchId,seq) also FK to Ball                                                                 | PK, index pending status                                                 | Worker upserts version and source after generation. Replace provisional fallback only with validated AI                                             |
| InningsSummary highlights        | inningsId also FK                                                                             | PK, check exactly three highlight entries                                | Worker writes validated trio against finalized innings once. Retain provenance                                                                      |
| PushSubscription optional device | id, userId                                                                                    | unique endpoint digest, index userId                                     | API registers with consent, protects endpoint and keys, removes revoked or expired subscription                                                     |
| Outbox publication intent        | id                                                                                            | unique eventKey, index unpublished dueAt                                 | Producer inserts with source transaction. Dispatcher leases, retries, marks acknowledged and prunes delivered intents after reconciliation          |

```mermaid
erDiagram
 Match ||--o{ Cycle : repeats
 Team ||--o{ Cycle : participates
 Team ||--o{ Player : fields
 Cycle ||--o{ Innings : contains
 Team ||--o{ Innings : bats
 Innings ||--o{ Over : contains
 Over ||--o{ Ball : records
 Match ||--o{ Ball : sequences
 Player ||--o{ Ball : faces
 User ||--o{ Prediction : submits
 Over ||--o{ Prediction : targets
 Prediction ||--o| Settlement : earns
 Match ||--o{ ChatMessage : hosts
 User ||--o{ ChatMessage : writes
 Ball ||--o| Commentary : grounds
 Innings ||--o| InningsSummary : grounds
 User ||--o{ PushSubscription : authorizes
```

Outbox references logical event keys across producers. No independent leaderboard table. Join settlements through predictions to overs and cycles. Match head and cached score must be reconstructible and updated in the ball transaction. Test constraints, rollback and restore before migration approval.

## PHASE-03 implemented schema

The original blueprint below covers later features too. The current Prisma schema
implements User plus Team, Player, Match, MatchCycle, Innings, Over and Ball only.
Team seedKey and roster `(teamId,position)` are unique. Match has two team FKs,
format quota, JSON-safe BIGINT lastSeq and nextDueAt. There is no User change.
MatchCycle has unique `(matchId,number)`, persisted result and completion time.
Innings has unique `(cycleId,number)` and a shared-schema-validated JSON state.
Partial unique indexes enforce at most one incomplete cycle per match and innings
per cycle. CHECK constraints bound format, team distinction, roster positions,
innings/over numbers, sequences and over counters. Migration SQL documents checks
and partial indexes that Prisma schema syntax cannot represent.

Over has unique `(inningsId,number)`, firstSeq, lastSeq, team runs, physical/legal
counts and six-ball completion time. Ball has composite primary key `(matchId,seq)`,
an indexed over FK, database recording timestamp and validated event JSON. The
primary key provides ordered suffix retrieval. Foreign keys use RESTRICT, so
deletion cannot silently erase history. Participant IDs in event/state JSON are
validated against the persisted rosters by the engine/service, not individual SQL
foreign keys. There are no per-player aggregate tables or public mutation APIs.

Migration `202612230002_cricket` adds only these tables, indexes and checks.
`202612230001_auth` is unchanged. Apply with `pnpm db:deploy`; provision demo
metadata explicitly with `pnpm demo:provision`. Never reset or force db push.
Transactions and snapshot semantics are explained in [ADR-006](decisions/ADR-006.md).

## PHASE-04 publication metadata

Additive migration `202612260001_ball_publication` extends Ball with publishedAt,
publishAttempts (nonnegative), nextPublishAt, leaseToken and leaseUntil (both null
or both present). The partial pending index supports bounded due claims; the
composite primary key is still the publication/delivery identity. Existing events,
scores, results, sequence values and old migrations are unchanged. Existing rows
become pending, then drain without changing their event payloads.

Ball itself is the durable outbox. Transaction defaults guarantee intent creation
with scoring. `SKIP LOCKED`, expiring claims and UUID fencing support concurrent
publishers; a retry can duplicate a Redis hint, never a per-connection application
delivery. Retain required Ball history and fixed publication metadata; no automatic
record deletion or separate permanent outbox payload. See [ADR-007](decisions/ADR-007.md).

## PHASE-05 implemented prediction model

Migration 202612260002_predictions adds Prediction and PredictionStatus only.
Foreign keys reference User, MatchCycle and the composite Innings(cycleId,number).
The target over is identified by (cycleId,innings,over), because its Over row does
not exist until the first physical delivery. Unique (userId,cycleId,innings,over)
enforces one immutable choice. An indexed cycle/innings/over/status supports
settlement. SQL checks bound innings, over, bucket and settlement state.

Pending rows have null points/settledAt. Settled rows have 0/3/10 points and a
timestamp; void rows have zero and a timestamp. No separate Settlement or
leaderboard table is needed. Aggregation reads a repeatable-read snapshot of the
latest cycle. Existing rows, migrations and Ball publication tracking are preserved.

## PHASE-06 chat and AI persistence

Additive migration `202612270001_social_ai` adds ChatMessage (UUID, match/user FKs,
approved text and database timestamp), Commentary (match/ballSeq composite PK and
Ball FK, text, ai/fallback source, update timestamp), and MatchUpdate (match/seq PK,
validated event JSON). History indexes support bounded chronological reads.
Match.lastUpdateSeq is independent of lastSeq; the same match lock orders
supplemental event commits. No ball frame or cricket sequence changes.

Ball defaults enqueue commentary durably, including pre-existing deliveries.
Pending index, next-at time, capped attempt counter and UUID lease/expiry support
bounded claims and recovery. Fenced completion prevents stale workers overwriting
accepted output. Repeated fallback attempts create no duplicate event; a later
validated AI selection replaces fallback at the same identity. All FKs restrict
deletion. MatchUpdate and history currently have no automatic retention/pruning;
deployment needs a reviewed storage policy. No InningsSummary table is implemented.
