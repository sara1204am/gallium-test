-- BL-03: Marketplace template lifecycle (brief §15.1).
-- Adds `lifecycle_status` to report_template_v2 and backfills from `is_published`.
-- Modeled as VARCHAR (repo convention — schema has no Prisma enums). Allowed
-- values: 'draft' | 'in_review' | 'published' | 'deprecated'.
-- Backward-compatible: `is_published` is preserved and kept in sync by the
-- service layer. New column defaults to 'draft' for any future inserts that
-- don't set it explicitly.

-- AlterTable: ADD COLUMN backfills every existing row to 'draft'.
ALTER TABLE "report_template_v2"
  ADD COLUMN "lifecycle_status" VARCHAR(20) NOT NULL DEFAULT 'draft';

-- Backfill: published templates become 'published'; everything else stays
-- 'draft'. (No 'in_review'/'deprecated' rows can exist before this migration.)
UPDATE "report_template_v2"
  SET "lifecycle_status" = 'published'
  WHERE "is_published" = true;

-- CreateIndex: the marketplace listing filters on lifecycle_status.
CREATE INDEX "report_template_v2_lifecycle_status_idx"
  ON "report_template_v2"("lifecycle_status");
