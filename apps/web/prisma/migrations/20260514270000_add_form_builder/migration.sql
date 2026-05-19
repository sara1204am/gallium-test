-- Form Builder v3 base (Tier 3 Wave 4 — opus item).
-- Four new tables that extend the Tier 1 `form_definition`:
--   - form_definition_h        : versioned schema snapshots (rollback target)
--   - form_field_override      : per-office field overrides (required/hidden/default)
--   - form_relation            : cross-table relations for select fields
--   - form_field_config        : per-field v3a block config (calc/validation/dep/format/mask)
-- The five v3a blocks live inside form_field_config.blocks_json as a JSON object.

-- ─── form_definition_h ───────────────────────────────────────────────────────
-- One row per (form, version). Inserted on every schema update; rollback copies
-- a historical row back into form_definition. Source-of-truth for diffs.
CREATE TABLE IF NOT EXISTS "form_definition_h" (
  "id"                 VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "form_definition_id" VARCHAR(50)  NOT NULL REFERENCES "form_definition"("id") ON DELETE CASCADE,
  "version"            INTEGER      NOT NULL,
  "schema_json"        JSONB        NOT NULL,
  "created_by"         VARCHAR(50)  NOT NULL REFERENCES "user"("id") ON DELETE RESTRICT,
  "created_at"         TIMESTAMP(0) NOT NULL DEFAULT now(),
  UNIQUE ("form_definition_id", "version")
);

CREATE INDEX IF NOT EXISTS "form_definition_h_form_idx"
  ON "form_definition_h"("form_definition_id");
CREATE INDEX IF NOT EXISTS "form_definition_h_version_idx"
  ON "form_definition_h"("form_definition_id", "version" DESC);

-- ─── form_field_override ─────────────────────────────────────────────────────
-- A specific office can override per-field properties (required, hidden, default,
-- label). The form definition itself is global; overrides are applied at render
-- time by the renderer when the request office matches.
CREATE TABLE IF NOT EXISTS "form_field_override" (
  "id"                 VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "form_definition_id" VARCHAR(50)  NOT NULL REFERENCES "form_definition"("id") ON DELETE CASCADE,
  "field_name"         VARCHAR(100) NOT NULL,
  "office_id"          VARCHAR(50)  NOT NULL REFERENCES "office"("id") ON DELETE CASCADE,
  "overrides"          JSONB        NOT NULL DEFAULT '{}'::jsonb,
  "created_at"         TIMESTAMP(0) NOT NULL DEFAULT now(),
  "updated_at"         DOUBLE PRECISION NOT NULL DEFAULT 0,
  UNIQUE ("form_definition_id", "field_name", "office_id")
);

CREATE INDEX IF NOT EXISTS "form_field_override_form_idx"
  ON "form_field_override"("form_definition_id");
CREATE INDEX IF NOT EXISTS "form_field_override_office_idx"
  ON "form_field_override"("office_id");

-- ─── form_relation ───────────────────────────────────────────────────────────
-- A select field can reference another model: e.g. a "manager" field whose
-- options come from `user` filtered by Casbin scope. The renderer uses this
-- to fetch options at runtime via the relations resolver.
CREATE TABLE IF NOT EXISTS "form_relation" (
  "id"                 VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "form_definition_id" VARCHAR(50)  NOT NULL REFERENCES "form_definition"("id") ON DELETE CASCADE,
  "field_name"         VARCHAR(100) NOT NULL,
  "target_model"       VARCHAR(100) NOT NULL,
  "target_field"       VARCHAR(100) NOT NULL,
  "display_field"      VARCHAR(100),
  "casbin_scope"       VARCHAR(100),
  "created_at"         TIMESTAMP(0) NOT NULL DEFAULT now(),
  UNIQUE ("form_definition_id", "field_name")
);

CREATE INDEX IF NOT EXISTS "form_relation_form_idx"
  ON "form_relation"("form_definition_id");

-- ─── form_field_config ───────────────────────────────────────────────────────
-- Per-field v3a block config + AI-generated NL metadata (label/help/placeholder
-- translations) + free-form meta. blocks_json shape: FieldBlocks
-- (calc, validation[], dependencyRule, format, mask).
CREATE TABLE IF NOT EXISTS "form_field_config" (
  "id"                 VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "form_definition_id" VARCHAR(50)  NOT NULL REFERENCES "form_definition"("id") ON DELETE CASCADE,
  "field_name"         VARCHAR(100) NOT NULL,
  "blocks_json"        JSONB        NOT NULL DEFAULT '{}'::jsonb,
  "nl_json"            JSONB        NOT NULL DEFAULT '{}'::jsonb,
  "meta"               JSONB        NOT NULL DEFAULT '{}'::jsonb,
  "created_at"         TIMESTAMP(0) NOT NULL DEFAULT now(),
  "updated_at"         DOUBLE PRECISION NOT NULL DEFAULT 0,
  UNIQUE ("form_definition_id", "field_name")
);

CREATE INDEX IF NOT EXISTS "form_field_config_form_idx"
  ON "form_field_config"("form_definition_id");
