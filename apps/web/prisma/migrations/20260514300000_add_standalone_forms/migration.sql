-- Standalone Forms (Tier 3 Wave 4 — opus item).
-- A standalone form re-uses form_definition for the schema but adds:
--   - activation (always | role | schedule cron)
--   - portal visibility (so beneficiary portals can host it)
--   - anonymous-allowed flag (submit without an authed session)
--   - alert routing target (an LLM proposes which role gets pinged on submit)
-- Placements describe how the form surfaces in the host UI; one form can have
-- many placements (e.g. inline on /signup AND a dedicated /apply page).
-- form_page hosts the dedicated-page placement kind.
-- form_access_token gates single-use submission URLs (e.g. emailed to a
-- specific recipient with a 7-day expiry).
--
-- This migration ALSO relaxes form_response.user_id to nullable so anonymous
-- responses can be persisted with userId = null (per scope's "submittedBy: null").

-- ─── form_standalone ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "form_standalone" (
  "id"                 VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "form_definition_id" VARCHAR(50)  NOT NULL REFERENCES "form_definition"("id") ON DELETE CASCADE,
  "name"               VARCHAR(200) NOT NULL,
  "description"        TEXT,
  "activation_kind"    VARCHAR(20)  NOT NULL DEFAULT 'always',  -- always | role | schedule
  "activation_value"   JSONB        NOT NULL DEFAULT '{}'::jsonb,
  "portal_visible"     BOOLEAN      NOT NULL DEFAULT FALSE,
  "anonymous_allowed"  BOOLEAN      NOT NULL DEFAULT FALSE,
  "alert_target_role"  VARCHAR(100),
  "status"             VARCHAR(20)  NOT NULL DEFAULT 'active',
  "created_by"         VARCHAR(50)  NOT NULL REFERENCES "user"("id") ON DELETE RESTRICT,
  "created_at"         TIMESTAMP(0) NOT NULL DEFAULT now(),
  "updated_at"         DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS "form_standalone_status_idx" ON "form_standalone"("status");
CREATE INDEX IF NOT EXISTS "form_standalone_form_idx" ON "form_standalone"("form_definition_id");
CREATE INDEX IF NOT EXISTS "form_standalone_portal_idx" ON "form_standalone"("portal_visible") WHERE "portal_visible" = TRUE;

-- ─── form_placement ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "form_placement" (
  "id"                 VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "form_standalone_id" VARCHAR(50)  NOT NULL REFERENCES "form_standalone"("id") ON DELETE CASCADE,
  "kind"               VARCHAR(30)  NOT NULL,                  -- inline | modal-button | sidebar-panel | widget | dedicated-page
  "target"             VARCHAR(200) NOT NULL,                  -- page slug, button label, panel id, etc.
  "config_json"        JSONB        NOT NULL DEFAULT '{}'::jsonb,
  "created_at"         TIMESTAMP(0) NOT NULL DEFAULT now(),
  "updated_at"         DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS "form_placement_standalone_idx" ON "form_placement"("form_standalone_id");
CREATE INDEX IF NOT EXISTS "form_placement_kind_target_idx" ON "form_placement"("kind", "target");

-- ─── form_page ──────────────────────────────────────────────────────────────
-- Optional landing page for the dedicated-page placement kind.
CREATE TABLE IF NOT EXISTS "form_page" (
  "id"                 VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "slug"               VARCHAR(100) NOT NULL UNIQUE,
  "title"              VARCHAR(200) NOT NULL,
  "body"               TEXT,
  "form_standalone_id" VARCHAR(50)  REFERENCES "form_standalone"("id") ON DELETE SET NULL,
  "published_at"       TIMESTAMP(0),
  "created_by"         VARCHAR(50)  NOT NULL REFERENCES "user"("id") ON DELETE RESTRICT,
  "created_at"         TIMESTAMP(0) NOT NULL DEFAULT now(),
  "updated_at"         DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS "form_page_published_idx" ON "form_page"("published_at");
CREATE INDEX IF NOT EXISTS "form_page_standalone_idx" ON "form_page"("form_standalone_id");

-- ─── form_access_token ──────────────────────────────────────────────────────
-- SHA-256 hashed token; single-use (consumed_at set on submission); expires.
CREATE TABLE IF NOT EXISTS "form_access_token" (
  "id"                 VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "form_standalone_id" VARCHAR(50)  NOT NULL REFERENCES "form_standalone"("id") ON DELETE CASCADE,
  "token_hash"         VARCHAR(128) NOT NULL,
  "recipient"          VARCHAR(254),
  "expires_at"         TIMESTAMP(0) NOT NULL,
  "consumed_at"        TIMESTAMP(0),
  "ip_address"         VARCHAR(45),
  "created_by"         VARCHAR(50)  NOT NULL REFERENCES "user"("id") ON DELETE RESTRICT,
  "created_at"         TIMESTAMP(0) NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "form_access_token_hash_idx" ON "form_access_token"("token_hash");
CREATE INDEX IF NOT EXISTS "form_access_token_standalone_idx" ON "form_access_token"("form_standalone_id");
CREATE INDEX IF NOT EXISTS "form_access_token_expires_idx" ON "form_access_token"("expires_at");

-- ─── form_response: relax user_id ───────────────────────────────────────────
-- Anonymous submission stores submittedBy: null.
ALTER TABLE "form_response" ALTER COLUMN "user_id" DROP NOT NULL;
