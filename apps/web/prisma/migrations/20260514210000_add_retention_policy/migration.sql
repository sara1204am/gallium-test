-- Configurable retention policies (Tier 3 Wave 1)
CREATE TABLE IF NOT EXISTS "retention_policy" (
  "id"         VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "model"      VARCHAR(100) NOT NULL,
  "label"      VARCHAR(200) NOT NULL,
  "days"       INTEGER      NOT NULL CHECK ("days" > 0),
  "action"     VARCHAR(20)  NOT NULL DEFAULT 'delete',
  "enabled"    BOOLEAN      NOT NULL DEFAULT true,
  "created_by" VARCHAR(50)  NOT NULL,
  "created_at" TIMESTAMP(0) NOT NULL DEFAULT now(),
  "updated_at" FLOAT        NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS "retention_policy_model_idx" ON "retention_policy"("model");
CREATE INDEX IF NOT EXISTS "retention_policy_enabled_idx" ON "retention_policy"("enabled");

-- Audit log: one row per scheduler run
CREATE TABLE IF NOT EXISTS "retention_audit_log" (
  "id"            VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "policy_id"     VARCHAR(50)  NOT NULL REFERENCES "retention_policy"("id") ON DELETE CASCADE,
  "deleted_count" INTEGER      NOT NULL DEFAULT 0,
  "threshold_at"  TIMESTAMP(3) NOT NULL,
  "ran_at"        TIMESTAMP(3) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "retention_audit_log_policy_idx" ON "retention_audit_log"("policy_id");
CREATE INDEX IF NOT EXISTS "retention_audit_log_ran_at_idx" ON "retention_audit_log"("ran_at");
