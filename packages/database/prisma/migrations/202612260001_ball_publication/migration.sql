-- Ball is the durable event log. Defaults create publication intent atomically
-- with every committed delivery, including retained pre-migration history.
ALTER TABLE "Ball"
  ADD COLUMN "publishedAt" TIMESTAMPTZ(3),
  ADD COLUMN "publishAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "nextPublishAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "leaseToken" UUID,
  ADD COLUMN "leaseUntil" TIMESTAMPTZ(3),
  ADD CONSTRAINT "Ball_publishAttempts_check" CHECK ("publishAttempts" >= 0),
  ADD CONSTRAINT "Ball_lease_check" CHECK (("leaseToken" IS NULL) = ("leaseUntil" IS NULL));

CREATE INDEX "Ball_pending_publication_idx" ON "Ball" ("nextPublishAt", "matchId", "seq")
  WHERE "publishedAt" IS NULL;
