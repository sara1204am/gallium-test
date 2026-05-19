-- Form Marketplace (Tier 3 Wave 4 — opus item).
-- A marketplace listing wraps a published form_definition with discovery
-- metadata (tags, summary, AI quality signals) and gates re-use through
-- explicit assignments. Assignments scope a form to offices / roles / portal
-- contexts and pin a version so an upgrade is opt-in.
--
-- form_response already exists from Tier 1; no change there.

CREATE TABLE IF NOT EXISTS "form_marketplace" (
  "id"                 VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "form_definition_id" VARCHAR(50)  NOT NULL REFERENCES "form_definition"("id") ON DELETE CASCADE,
  "title"              VARCHAR(200) NOT NULL,
  "summary"            TEXT,
  "tags"               TEXT[]       NOT NULL DEFAULT '{}',
  "published_version"  INTEGER      NOT NULL,
  "published_by"       VARCHAR(50)  NOT NULL REFERENCES "user"("id") ON DELETE RESTRICT,
  "status"             VARCHAR(20)  NOT NULL DEFAULT 'active',
  "ai_quality_score"   DOUBLE PRECISION,
  "ai_duplicate_of"    VARCHAR(50)  REFERENCES "form_marketplace"("id") ON DELETE SET NULL,
  "ai_gaps_json"       JSONB        NOT NULL DEFAULT '[]'::jsonb,
  "ai_workflow_json"   JSONB        NOT NULL DEFAULT '{}'::jsonb,
  "created_at"         TIMESTAMP(0) NOT NULL DEFAULT now(),
  "updated_at"         DOUBLE PRECISION NOT NULL DEFAULT 0,
  UNIQUE ("form_definition_id", "published_version")
);

CREATE INDEX IF NOT EXISTS "form_marketplace_status_idx" ON "form_marketplace"("status");
CREATE INDEX IF NOT EXISTS "form_marketplace_form_def_idx" ON "form_marketplace"("form_definition_id");
CREATE INDEX IF NOT EXISTS "form_marketplace_tags_gin_idx" ON "form_marketplace" USING GIN ("tags");

-- form_assignment: a tenant scope (office/role/portal) consuming a marketplace
-- listing at a pinned version. When the listing version advances, this row
-- shows "upgrade available" until an explicit upgrade re-pins.
CREATE TABLE IF NOT EXISTS "form_assignment" (
  "id"             VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "marketplace_id" VARCHAR(50)  NOT NULL REFERENCES "form_marketplace"("id") ON DELETE CASCADE,
  "scope_kind"     VARCHAR(20)  NOT NULL,                 -- office | role | portal | global
  "scope_value"    VARCHAR(100),                          -- office id, role name, portal slug, or NULL for global
  "pinned_version" INTEGER      NOT NULL,
  "assigned_by"    VARCHAR(50)  NOT NULL REFERENCES "user"("id") ON DELETE RESTRICT,
  "created_at"     TIMESTAMP(0) NOT NULL DEFAULT now(),
  "updated_at"     DOUBLE PRECISION NOT NULL DEFAULT 0,
  UNIQUE ("marketplace_id", "scope_kind", "scope_value")
);

CREATE INDEX IF NOT EXISTS "form_assignment_market_idx" ON "form_assignment"("marketplace_id");
CREATE INDEX IF NOT EXISTS "form_assignment_scope_idx" ON "form_assignment"("scope_kind", "scope_value");
