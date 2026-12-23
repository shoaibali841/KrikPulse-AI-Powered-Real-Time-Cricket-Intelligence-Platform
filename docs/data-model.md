# Proposed PostgreSQL model

The User model is implemented in CODEX-02; see [actual auth schema](authentication.md).
All other rows below remain planning only. PK and unique keys imply indexes. FK references target the named PK unless noted. Use stable IDs, UTC timestamps and restricted deletes for historical references. Index foreign keys used in joins. Scope roster and side references to competing teams. Validate cross-row invariants in the same transaction. Store facts once and rebuild projections from them.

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
