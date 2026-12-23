-- CreateTable
-- Additive migration. Existing users and authentication migration remain unchanged.
CREATE TABLE "Team" (
    "id" UUID NOT NULL,
    "seedKey" VARCHAR(100) NOT NULL,
    "name" VARCHAR(100) NOT NULL,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Player" (
    "id" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" VARCHAR(100) NOT NULL,

    CONSTRAINT "Player_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Match" (
    "id" VARCHAR(64) NOT NULL,
    "homeId" UUID NOT NULL,
    "awayId" UUID NOT NULL,
    "maxLegalBalls" INTEGER NOT NULL DEFAULT 120,
    "lastSeq" BIGINT NOT NULL DEFAULT 0,
    "nextDueAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchCycle" (
    "id" UUID NOT NULL,
    "matchId" VARCHAR(64) NOT NULL,
    "number" INTEGER NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),
    "result" JSONB,

    CONSTRAINT "MatchCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Innings" (
    "id" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "state" JSONB NOT NULL,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Innings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Over" (
    "id" UUID NOT NULL,
    "inningsId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "firstSeq" BIGINT NOT NULL,
    "lastSeq" BIGINT NOT NULL,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "legalBalls" INTEGER NOT NULL DEFAULT 0,
    "physicalBalls" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Over_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ball" (
    "matchId" VARCHAR(64) NOT NULL,
    "seq" BIGINT NOT NULL,
    "overId" UUID NOT NULL,
    "event" JSONB NOT NULL,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Ball_pkey" PRIMARY KEY ("matchId","seq")
);

-- CreateIndex
CREATE UNIQUE INDEX "Team_seedKey_key" ON "Team"("seedKey");

-- CreateIndex
CREATE UNIQUE INDEX "Player_teamId_position_key" ON "Player"("teamId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "MatchCycle_matchId_number_key" ON "MatchCycle"("matchId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Innings_cycleId_number_key" ON "Innings"("cycleId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Over_inningsId_number_key" ON "Over"("inningsId", "number");

-- CreateIndex
CREATE INDEX "Ball_overId_idx" ON "Ball"("overId");

-- AddForeignKey
ALTER TABLE "Player" ADD CONSTRAINT "Player_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_homeId_fkey" FOREIGN KEY ("homeId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_awayId_fkey" FOREIGN KEY ("awayId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchCycle" ADD CONSTRAINT "MatchCycle_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "MatchCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Over" ADD CONSTRAINT "Over_inningsId_fkey" FOREIGN KEY ("inningsId") REFERENCES "Innings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_overId_fkey" FOREIGN KEY ("overId") REFERENCES "Over"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prisma does not express these partial indexes/check constraints.
CREATE UNIQUE INDEX "MatchCycle_one_active" ON "MatchCycle" ("matchId") WHERE "completedAt" IS NULL;
CREATE UNIQUE INDEX "Innings_one_active" ON "Innings" ("cycleId") WHERE "completedAt" IS NULL;
ALTER TABLE "Player" ADD CONSTRAINT "Player_position_check" CHECK ("position" BETWEEN 0 AND 10);
ALTER TABLE "Match" ADD CONSTRAINT "Match_format_check" CHECK ("homeId" <> "awayId" AND "maxLegalBalls" BETWEEN 6 AND 120 AND "maxLegalBalls" % 6 = 0);
ALTER TABLE "Match" ADD CONSTRAINT "Match_sequence_check" CHECK ("lastSeq" BETWEEN 0 AND 9007199254740991);
ALTER TABLE "MatchCycle" ADD CONSTRAINT "MatchCycle_number_check" CHECK ("number" > 0);
ALTER TABLE "MatchCycle" ADD CONSTRAINT "MatchCycle_result_check" CHECK (("completedAt" IS NULL) = ("result" IS NULL));
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_number_check" CHECK ("number" IN (1, 2));
ALTER TABLE "Over" ADD CONSTRAINT "Over_counts_check" CHECK ("number" BETWEEN 1 AND 20 AND "firstSeq" > 0 AND "lastSeq" >= "firstSeq" AND "legalBalls" BETWEEN 0 AND 6 AND "physicalBalls" >= "legalBalls" AND "runs" >= 0);
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_sequence_check" CHECK ("seq" BETWEEN 1 AND 9007199254740991);
