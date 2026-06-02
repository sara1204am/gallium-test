-- BL-05: Marketplace import provenance (brief §15.2).
-- Links an imported copy back to its source so the importer can be notified
-- when the source changes ("sync or ignore"). All columns nullable and
-- backward-compatible: existing rows (and non-imported templates) stay null.

ALTER TABLE "report_template_v2"
  ADD COLUMN "source_template_id" VARCHAR(50),
  ADD COLUMN "source_version" VARCHAR(20),
  ADD COLUMN "source_updated_at" DOUBLE PRECISION;

CREATE INDEX "report_template_v2_source_template_id_idx"
  ON "report_template_v2"("source_template_id");
