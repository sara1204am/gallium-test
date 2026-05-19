-- Reports-advanced: PDF output + sub-reports + chart SVG (Tier 3 Wave 1)
ALTER TABLE "report_execution" ADD COLUMN IF NOT EXISTS "storage_key"  VARCHAR(500);
ALTER TABLE "report_execution" ADD COLUMN IF NOT EXISTS "pdf_status"   VARCHAR(20) DEFAULT 'NA';
ALTER TABLE "report_execution" ADD COLUMN IF NOT EXISTS "ai_summary"   TEXT;

CREATE INDEX IF NOT EXISTS "report_execution_pdf_status_idx" ON "report_execution"("pdf_status");

-- Sub-report: a report_template can embed another template's data inline
CREATE TABLE IF NOT EXISTS "report_subreport" (
  "id"              VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "parent_id"       VARCHAR(50)  NOT NULL REFERENCES "report_template"("id") ON DELETE CASCADE,
  "child_id"        VARCHAR(50)  NOT NULL REFERENCES "report_template"("id") ON DELETE CASCADE,
  "placeholder_key" VARCHAR(100) NOT NULL,
  "sort_order"      INTEGER      NOT NULL DEFAULT 0,
  UNIQUE("parent_id", "placeholder_key")
);

CREATE INDEX IF NOT EXISTS "report_subreport_parent_idx" ON "report_subreport"("parent_id");
