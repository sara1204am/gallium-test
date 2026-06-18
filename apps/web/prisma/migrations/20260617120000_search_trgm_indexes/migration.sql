-- Quick-search (command palette) performance — plan Phase 3 / CRITICAL 2.
--
-- The GET search runs case-insensitive ILIKE (prefix-first via startsWith, with a
-- substring fallback via contains). A btree index does NOT serve ILIKE, so we use
-- pg_trgm GIN indexes, which accelerate ILIKE for BOTH prefix and substring on the
-- searched columns. Managed as raw SQL because trigram indexes aren't expressible
-- in schema.prisma without preview features; Prisma will not try to manage/drop
-- them (no schema drift).
--
-- Note: plain CREATE INDEX (not CONCURRENTLY) — Prisma wraps each migration in a
-- transaction, and CREATE INDEX CONCURRENTLY cannot run inside one. The locks are
-- brief for these tables; for a very large prod table, build the index out-of-band
-- with CONCURRENTLY and then mark this migration as applied.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- beneficiary: firstName / lastName / email / username
CREATE INDEX IF NOT EXISTS "beneficiary_first_name_trgm_idx" ON "beneficiary" USING gin ("first_name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "beneficiary_last_name_trgm_idx" ON "beneficiary" USING gin ("last_name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "beneficiary_email_trgm_idx" ON "beneficiary" USING gin ("email" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "beneficiary_username_trgm_idx" ON "beneficiary" USING gin ("username" gin_trgm_ops);

-- dms: name
CREATE INDEX IF NOT EXISTS "dms_name_trgm_idx" ON "dms" USING gin ("name" gin_trgm_ops);

-- form_definition: name / slug
CREATE INDEX IF NOT EXISTS "form_definition_name_trgm_idx" ON "form_definition" USING gin ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "form_definition_slug_trgm_idx" ON "form_definition" USING gin ("slug" gin_trgm_ops);
