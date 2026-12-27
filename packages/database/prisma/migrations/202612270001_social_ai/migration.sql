ALTER TABLE "Match" ADD COLUMN "lastUpdateSeq" BIGINT NOT NULL DEFAULT 0 CHECK ("lastUpdateSeq" BETWEEN 0 AND 9007199254740991);
ALTER TABLE "Ball"
  ADD COLUMN "commentaryDone" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "commentaryAttempts" INTEGER NOT NULL DEFAULT 0 CHECK ("commentaryAttempts" >= 0),
  ADD COLUMN "commentaryNextAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "commentaryLease" UUID,
  ADD COLUMN "commentaryLeaseUntil" TIMESTAMPTZ(3),
  ADD CONSTRAINT "Ball_commentary_lease_check" CHECK (("commentaryLease" IS NULL) = ("commentaryLeaseUntil" IS NULL));
CREATE INDEX "Ball_pending_commentary_idx" ON "Ball"("commentaryNextAt","matchId","seq") WHERE NOT "commentaryDone";
CREATE TABLE "ChatMessage" (
  "id" UUID NOT NULL PRIMARY KEY,
  "matchId" VARCHAR(64) NOT NULL REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "text" VARCHAR(500) NOT NULL CHECK (length("text") > 0),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ChatMessage_matchId_createdAt_id_idx" ON "ChatMessage"("matchId","createdAt","id");
CREATE TABLE "Commentary" (
  "matchId" VARCHAR(64) NOT NULL,
  "ballSeq" BIGINT NOT NULL,
  "text" VARCHAR(1000) NOT NULL CHECK (length("text") > 0),
  "source" VARCHAR(8) NOT NULL CHECK ("source" IN ('ai','fallback')),
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  PRIMARY KEY ("matchId","ballSeq"),
  FOREIGN KEY ("matchId","ballSeq") REFERENCES "Ball"("matchId","seq") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "MatchUpdate" (
  "matchId" VARCHAR(64) NOT NULL REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "seq" BIGINT NOT NULL CHECK ("seq" BETWEEN 1 AND 9007199254740991),
  "event" JSONB NOT NULL,
  PRIMARY KEY ("matchId","seq")
);
