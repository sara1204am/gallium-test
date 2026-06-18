-- More pg_trgm GIN indexes for the search providers added after the initial
-- migration (office, user, report_template_v2). Same rationale as
-- 20260617120000_search_trgm_indexes: accelerate case-insensitive ILIKE
-- (prefix-first + substring fallback) for the quick search. Without these, those
-- three entities fall back to sequential scans.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- office: name / code
CREATE INDEX IF NOT EXISTS "office_name_trgm_idx" ON "office" USING gin ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "office_code_trgm_idx" ON "office" USING gin ("code" gin_trgm_ops);

-- user: firstName / lastName / email / username  ("user" is a reserved word → quoted)
CREATE INDEX IF NOT EXISTS "user_first_name_trgm_idx" ON "user" USING gin ("first_name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "user_last_name_trgm_idx" ON "user" USING gin ("last_name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "user_email_trgm_idx" ON "user" USING gin ("email" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "user_username_trgm_idx" ON "user" USING gin ("username" gin_trgm_ops);

-- report_template_v2 (Prisma model ReportTemplate): name / slug
CREATE INDEX IF NOT EXISTS "report_template_v2_name_trgm_idx" ON "report_template_v2" USING gin ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "report_template_v2_slug_trgm_idx" ON "report_template_v2" USING gin ("slug" gin_trgm_ops);
