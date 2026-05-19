-- Data Import: batch tracking + row-level status (Tier 3 Wave 1)
CREATE TABLE IF NOT EXISTS "data_import_batch" (
  "id"              VARCHAR(50)   PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "user_id"         VARCHAR(50)   NOT NULL,
  "office_id"       VARCHAR(50),
  "entity_type"     VARCHAR(50)   NOT NULL DEFAULT 'beneficiary',
  "file_name"       VARCHAR(255)  NOT NULL,
  "status"          VARCHAR(20)   NOT NULL DEFAULT 'MAPPING',
  "mapping"         JSONB         NOT NULL DEFAULT '{}',
  "imported_count"  INTEGER       NOT NULL DEFAULT 0,
  "failed_count"    INTEGER       NOT NULL DEFAULT 0,
  "total_rows"      INTEGER       NOT NULL DEFAULT 0,
  "job_id"          VARCHAR(100),
  "created_at"      TIMESTAMP(0)  NOT NULL DEFAULT now(),
  "updated_at"      FLOAT         NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS "data_import_batch_user_idx"   ON "data_import_batch"("user_id");
CREATE INDEX IF NOT EXISTS "data_import_batch_status_idx" ON "data_import_batch"("status");
CREATE INDEX IF NOT EXISTS "data_import_batch_created_idx" ON "data_import_batch"("created_at" DESC);

CREATE TABLE IF NOT EXISTS "data_import_row" (
  "id"         VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "batch_id"   VARCHAR(50)  NOT NULL REFERENCES "data_import_batch"("id") ON DELETE CASCADE,
  "row_index"  INTEGER      NOT NULL,
  "entity_id"  VARCHAR(50),
  "status"     VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
  "error"      TEXT,
  "raw_data"   JSONB        NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS "data_import_row_batch_idx"  ON "data_import_row"("batch_id");
CREATE INDEX IF NOT EXISTS "data_import_row_status_idx" ON "data_import_row"("status");
