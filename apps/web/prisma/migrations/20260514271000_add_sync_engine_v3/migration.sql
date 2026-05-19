-- SyncEngine v3 (Wave 6 — opus item)
-- Op-log + idempotency + per-field 3-way merge. Tables:
--   sync_op_log         — server-side replay-safety record (PK = client-side UUIDv7 opId)
--   entity_version_log  — bounded history (last N versions) for 3-way merge base lookup
--   sync_conflict       — surfaced unresolved per-field conflicts (UI resolves via fresh op)
--
-- beneficiary.version already exists (added in earlier migration). Adding
-- lastSyncedAt for client-driven pull cadence.

ALTER TABLE "beneficiary"
  ADD COLUMN IF NOT EXISTS "last_synced_at" TIMESTAMP(0);

CREATE TABLE IF NOT EXISTS "sync_op_log" (
  "op_id"        VARCHAR(50)   PRIMARY KEY,         -- client-generated UUIDv7
  "entity_type"  VARCHAR(50)   NOT NULL,
  "entity_id"    VARCHAR(50)   NOT NULL,
  "kind"         VARCHAR(10)   NOT NULL,            -- create | update | delete
  "author_id"    VARCHAR(50)   NOT NULL,
  "device_id"    VARCHAR(80),
  "applied_at"   TIMESTAMP(3)  NOT NULL DEFAULT now(),
  "result"       VARCHAR(20)   NOT NULL,            -- applied | conflict | dropped
  "result_version" INTEGER
);

CREATE INDEX IF NOT EXISTS "sync_op_log_entity_idx"
  ON "sync_op_log"("entity_type", "entity_id", "applied_at" DESC);
CREATE INDEX IF NOT EXISTS "sync_op_log_author_idx"
  ON "sync_op_log"("author_id", "applied_at" DESC);
CREATE INDEX IF NOT EXISTS "sync_op_log_result_idx"
  ON "sync_op_log"("result");

CREATE TABLE IF NOT EXISTS "entity_version_log" (
  "id"           VARCHAR(50)   PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "entity_type"  VARCHAR(50)   NOT NULL,
  "entity_id"    VARCHAR(50)   NOT NULL,
  "version"      INTEGER       NOT NULL,
  "snapshot"     JSONB         NOT NULL,
  "created_at"   TIMESTAMP(3)  NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "entity_version_log_entity_version_uq"
  ON "entity_version_log"("entity_type", "entity_id", "version");
CREATE INDEX IF NOT EXISTS "entity_version_log_entity_idx"
  ON "entity_version_log"("entity_type", "entity_id");
CREATE INDEX IF NOT EXISTS "entity_version_log_created_idx"
  ON "entity_version_log"("created_at" DESC);

CREATE TABLE IF NOT EXISTS "sync_conflict" (
  "id"             VARCHAR(50)   PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "op_id"          VARCHAR(50)   NOT NULL,
  "entity_type"    VARCHAR(50)   NOT NULL,
  "entity_id"      VARCHAR(50)   NOT NULL,
  "field"          VARCHAR(100)  NOT NULL,
  "base_value"     JSONB,
  "current_value"  JSONB,
  "proposed_value" JSONB,
  "author_id"      VARCHAR(50)   NOT NULL,
  "detected_at"    TIMESTAMP(3)  NOT NULL DEFAULT now(),
  "resolved_at"    TIMESTAMP(3),
  "resolution"     VARCHAR(20)               -- kept_current | accepted_proposed | merged | dropped
);

CREATE INDEX IF NOT EXISTS "sync_conflict_entity_idx"
  ON "sync_conflict"("entity_type", "entity_id");
CREATE INDEX IF NOT EXISTS "sync_conflict_resolved_idx"
  ON "sync_conflict"("resolved_at");
CREATE INDEX IF NOT EXISTS "sync_conflict_author_idx"
  ON "sync_conflict"("author_id", "detected_at" DESC);
