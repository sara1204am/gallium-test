-- Anonymizer: PII redaction jobs + audit (Tier 3 Wave 1)
CREATE TABLE IF NOT EXISTS "anonymizer_log" (
  "id"               VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "entity_type"      VARCHAR(50)  NOT NULL,
  "entity_id"        VARCHAR(50)  NOT NULL,
  "requested_by"     VARCHAR(50)  NOT NULL,
  "fields_redacted"  TEXT[]       NOT NULL DEFAULT '{}',
  "status"           VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
  "error"            TEXT,
  "job_id"           VARCHAR(100),
  "created_at"       TIMESTAMP(3) NOT NULL DEFAULT now(),
  "completed_at"     TIMESTAMP(3)
);

CREATE INDEX IF NOT EXISTS "anonymizer_log_entity_idx"  ON "anonymizer_log"("entity_type", "entity_id");
CREATE INDEX IF NOT EXISTS "anonymizer_log_status_idx"  ON "anonymizer_log"("status");
CREATE INDEX IF NOT EXISTS "anonymizer_log_created_idx" ON "anonymizer_log"("created_at" DESC);
