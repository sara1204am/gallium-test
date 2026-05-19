-- AlterTable: multi-tenant office scope for the polymorphic `dms` model.
ALTER TABLE "dms" ADD COLUMN     "office_id" VARCHAR(50);

-- Backfill office_id from the parent entity, where derivable. Rows whose
-- parent type is unknown or has no office stay NULL — a scoped query excludes
-- NULLs (fail-closed); an admin still sees them; they can be backfilled later.

-- model='beneficiary' → the beneficiary's office.
UPDATE "dms" d
  SET "office_id" = b."office_id"
  FROM "beneficiary" b
  WHERE d."model" = 'beneficiary' AND d."model_id" = b."id";

-- model='office' → the row's model_id IS the office id.
UPDATE "dms" d
  SET "office_id" = d."model_id"
  WHERE d."model" = 'office'
    AND EXISTS (SELECT 1 FROM "office" o WHERE o."id" = d."model_id");

-- model='user' → the uploader's office (first office the user belongs to).
UPDATE "dms" d
  SET "office_id" = uo."office_id"
  FROM (
    SELECT DISTINCT ON ("user_id") "user_id", "office_id"
      FROM "user_office"
      WHERE "office_id" IS NOT NULL AND ("soft_delete" = false OR "soft_delete" IS NULL)
      ORDER BY "user_id", "office_id"
  ) uo
  WHERE d."model" = 'user' AND d."model_id" = uo."user_id";

-- CreateIndex
CREATE INDEX "dms_office_id_idx" ON "dms"("office_id");
