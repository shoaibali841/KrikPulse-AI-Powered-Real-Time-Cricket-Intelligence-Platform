CREATE TYPE "PredictionStatus" AS ENUM ('pending', 'settled', 'void');
CREATE TABLE "Prediction" (
  "id" UUID NOT NULL PRIMARY KEY,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "cycleId" UUID NOT NULL REFERENCES "MatchCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "innings" INTEGER NOT NULL CHECK ("innings" BETWEEN 1 AND 2),
  "over" INTEGER NOT NULL CHECK ("over" BETWEEN 1 AND 20),
  "bucket" VARCHAR(5) NOT NULL CHECK ("bucket" IN ('0-5', '6-10', '11+')),
  "status" "PredictionStatus" NOT NULL DEFAULT 'pending',
  "points" INTEGER,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "settledAt" TIMESTAMPTZ(3),
  FOREIGN KEY ("cycleId", "innings") REFERENCES "Innings"("cycleId", "number") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Prediction_settlement_check" CHECK (
    ("status" = 'pending' AND "points" IS NULL AND "settledAt" IS NULL) OR
    ("status" = 'settled' AND "points" IS NOT NULL AND "points" IN (0, 3, 10) AND "settledAt" IS NOT NULL) OR
    ("status" = 'void' AND "points" IS NOT NULL AND "points" = 0 AND "settledAt" IS NOT NULL)
  )
);
CREATE UNIQUE INDEX "Prediction_userId_cycleId_innings_over_key" ON "Prediction"("userId", "cycleId", "innings", "over");
CREATE INDEX "Prediction_cycleId_innings_over_status_idx" ON "Prediction"("cycleId", "innings", "over", "status");
