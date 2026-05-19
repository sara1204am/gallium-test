-- Schema Studio (Tier 3 Wave 4) — dev-only schema-evolution surface.
-- A draft holds the AI-proposed diff and tracks its lifecycle through
-- apply / revert. Status transitions:
--   pending → applied   (diff written to filesystem + DB migrated)
--   pending → failed    (apply blew up; error captured for inspection)
--   applied → reverted  (undo took the diff back out of the filesystem)
-- The table itself ships to prod even though the UI does not — the migration
-- needs to be applicable everywhere so `prisma migrate deploy` stays green.

CREATE TABLE IF NOT EXISTS "form_schema_draft" (
  "id"           VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "name"         VARCHAR(150) NOT NULL,
  "description"  TEXT,
  "nl_prompt"    TEXT         NOT NULL,
  "diff_json"    JSONB        NOT NULL DEFAULT '{}'::jsonb,
  "status"       VARCHAR(20)  NOT NULL DEFAULT 'pending',
  "error"        TEXT,
  "migration_name" VARCHAR(200),
  "applied_at"   TIMESTAMP(0),
  "reverted_at"  TIMESTAMP(0),
  "created_by"   VARCHAR(50)  NOT NULL REFERENCES "user"("id") ON DELETE RESTRICT,
  "created_at"   TIMESTAMP(0) NOT NULL DEFAULT now(),
  "updated_at"   DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS "form_schema_draft_status_idx" ON "form_schema_draft"("status");
CREATE INDEX IF NOT EXISTS "form_schema_draft_created_by_idx" ON "form_schema_draft"("created_by");
CREATE INDEX IF NOT EXISTS "form_schema_draft_created_at_idx" ON "form_schema_draft"("created_at" DESC);
