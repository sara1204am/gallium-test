-- REQ-20: absorb form-engine authoring metadata into `catalog` so the
-- `form_engine_catalog` table can be retired. The earlier
-- `copy_form_engine_catalog` migration already created `catalog` rows
-- (scope='project', same id) + `catalog_item` rows. This migration:
--   1. adds the authoring columns,
--   2. backfills them from `form_engine_catalog` (matched 1:1 by id),
--   3. removes the orphan `catalog_item` rows that the copy created (the
--      authoring repository now reads options from the `fe_options` JSON blob;
--      runtime catalogs published from the workbench keep their own
--      `catalog_item` rows under different codes).

-- 1. Columns ------------------------------------------------------------------
ALTER TABLE "catalog" ADD COLUMN     "fe_uid"          CHAR(8);
ALTER TABLE "catalog" ADD COLUMN     "fe_aliases"      JSONB;
ALTER TABLE "catalog" ADD COLUMN     "fe_editable"     BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "catalog" ADD COLUMN     "fe_title"        TEXT;
ALTER TABLE "catalog" ADD COLUMN     "fe_note"         TEXT;
ALTER TABLE "catalog" ADD COLUMN     "fe_component_id" VARCHAR(50);
ALTER TABLE "catalog" ADD COLUMN     "fe_options"      JSONB;

-- 2. Backfill from form_engine_catalog (no-op where the table is empty). The
--    copy migration preserved the original id, so we match on it.
UPDATE "catalog" c
SET
  "fe_uid"          = fec."uid",
  "fe_aliases"      = fec."aliases"::jsonb,
  "fe_editable"     = fec."editable",
  "fe_title"        = fec."title",
  "fe_note"         = fec."note",
  "fe_component_id" = fec."component_id",
  "fe_options"      = fec."options"::jsonb
FROM "form_engine_catalog" fec
WHERE c."id" = fec."id";

-- 3. Drop the orphan catalog_item rows created by copy_form_engine_catalog for
--    these absorbed authoring catalogs (options now live in fe_options).
DELETE FROM "catalog_item" ci
USING "catalog" c
WHERE ci."catalog_id" = c."id"
  AND c."scope" = 'project'
  AND c."fe_options" IS NOT NULL;

-- 4. Indexes / constraints ----------------------------------------------------
CREATE UNIQUE INDEX "catalog_fe_uid_key" ON "catalog"("fe_uid");
CREATE INDEX "catalog_fe_component_idx" ON "catalog"("fe_component_id");
