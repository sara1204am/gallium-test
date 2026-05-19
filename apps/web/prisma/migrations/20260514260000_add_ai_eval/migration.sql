-- Tier 3: ai_eval — nightly LLM eval harness.
-- One row per test case. The nightly job upserts results into this table.
-- CI fails if pass rate < 95% based on the most recent run.

CREATE TABLE "ai_eval" (
  "id"           VARCHAR(100)  NOT NULL,
  "surface"      VARCHAR(50)   NOT NULL,
  "description"  VARCHAR(255)  NOT NULL,
  "input"        JSONB         NOT NULL,
  "expected"     TEXT          NOT NULL,
  "actual"       TEXT,
  "passed"       BOOLEAN       NOT NULL DEFAULT false,
  "last_passed"  TIMESTAMP(0),
  "last_run_at"  TIMESTAMP(0),
  "created_at"   TIMESTAMP(0)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"   DOUBLE PRECISION NOT NULL DEFAULT 0,
  PRIMARY KEY ("id")
);

CREATE INDEX "ai_eval_surface_idx" ON "ai_eval"("surface");
CREATE INDEX "ai_eval_passed_idx"  ON "ai_eval"("passed");
CREATE INDEX "ai_eval_run_at_idx"  ON "ai_eval"("last_run_at");
