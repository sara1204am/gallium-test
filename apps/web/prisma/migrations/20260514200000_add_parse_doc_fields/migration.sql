-- parse_status + parsed_text on dms (Tier 3 Wave 1: parse-doc job)
ALTER TABLE "dms" ADD COLUMN IF NOT EXISTS "parse_status" VARCHAR(20) DEFAULT 'PENDING';
ALTER TABLE "dms" ADD COLUMN IF NOT EXISTS "parsed_text" TEXT;

CREATE INDEX IF NOT EXISTS "dms_parse_status_idx" ON "dms"("parse_status");
