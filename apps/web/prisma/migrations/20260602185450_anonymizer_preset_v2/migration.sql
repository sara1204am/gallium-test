-- Replace the v1 field-list preset table with the v2 faker-rule table.
-- The v1 table is empty on this branch (never merged), so DROP + CREATE is
-- safe. If any rows existed, this migration would need an explicit data
-- transformation step — but spec §1 changes the data model entirely
-- (fields list → rule string), so v1 rows are not preservable as-is.

DROP TABLE IF EXISTS "anonymizer_preset";

CREATE TABLE "anonymizer_preset" (
    "id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "rule" VARCHAR(120) NOT NULL,
    "icon" VARCHAR(50),
    "created_by" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "anonymizer_preset_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "anonymizer_preset_name_idx" ON "anonymizer_preset"("name");
