-- AlterTable
ALTER TABLE "data_import_batch" ADD COLUMN     "child_entity_type" VARCHAR(50),
ADD COLUMN     "child_fk_column" VARCHAR(50),
ADD COLUMN     "child_fk_lookup" VARCHAR(20),
ADD COLUMN     "duplicateStrategy" VARCHAR(20) NOT NULL DEFAULT 'skip',
ADD COLUMN     "file_encoding" VARCHAR(20),
ADD COLUMN     "file_key_child" VARCHAR(500),
ADD COLUMN     "file_key_parent" VARCHAR(500),
ADD COLUMN     "level" VARCHAR(10) NOT NULL DEFAULT 'SINGLE',
ADD COLUMN     "parent_entity_type" VARCHAR(50),
ADD COLUMN     "parent_key_column" VARCHAR(50),
ADD COLUMN     "upsert_key" VARCHAR(50),
ADD COLUMN     "validationStatus" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "validation_errors" JSONB;

-- AlterTable
ALTER TABLE "data_import_row" ADD COLUMN     "diff_json" JSONB,
ADD COLUMN     "field_errors" JSONB,
ADD COLUMN     "level" VARCHAR(10) NOT NULL DEFAULT 'PARENT',
ADD COLUMN     "parent_row_id" VARCHAR(50);

-- AlterTable
ALTER TABLE "entity_audit_log" ADD COLUMN     "import_batch_id" VARCHAR(50);

-- AlterTable
ALTER TABLE "entity_version_log" ADD COLUMN     "import_batch_id" VARCHAR(50);

-- CreateTable
CREATE TABLE "data_import_template" (
    "id" VARCHAR(50) NOT NULL,
    "owner_id" VARCHAR(50) NOT NULL,
    "office_id" VARCHAR(50),
    "name" VARCHAR(255) NOT NULL,
    "entity_type" VARCHAR(50) NOT NULL,
    "level" VARCHAR(10) NOT NULL DEFAULT 'SINGLE',
    "parent_mapping" JSONB,
    "child_mapping" JSONB,
    "is_shared_with_office" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "data_import_template_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "data_import_template_owner_id_idx" ON "data_import_template"("owner_id");

-- CreateIndex
CREATE INDEX "data_import_template_office_id_is_shared_with_office_idx" ON "data_import_template"("office_id", "is_shared_with_office");

-- CreateIndex
CREATE INDEX "data_import_template_entity_type_level_idx" ON "data_import_template"("entity_type", "level");

-- CreateIndex
CREATE INDEX "data_import_batch_validationStatus_idx" ON "data_import_batch"("validationStatus");

-- CreateIndex
CREATE INDEX "data_import_row_batch_id_level_idx" ON "data_import_row"("batch_id", "level");

-- CreateIndex
CREATE INDEX "data_import_row_parent_row_id_idx" ON "data_import_row"("parent_row_id");

-- CreateIndex
CREATE INDEX "entity_audit_log_import_batch_idx" ON "entity_audit_log"("import_batch_id");

-- CreateIndex
CREATE INDEX "entity_version_log_import_batch_idx" ON "entity_version_log"("import_batch_id");

-- AddForeignKey
ALTER TABLE "data_import_template" ADD CONSTRAINT "data_import_template_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_import_template" ADD CONSTRAINT "data_import_template_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "office"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: promote embedded _upsertKey from the mapping JSON to the new column.
-- Existing in-flight or terminal batches that used the magic string keep working.
UPDATE "data_import_batch"
SET "upsert_key" = mapping->>'_upsertKey'
WHERE mapping->>'_upsertKey' IS NOT NULL
  AND "upsert_key" IS NULL;

-- Backfill: strip the magic key from mapping so the JSON contains only
-- {fieldName: csvColumn} entries, matching the new contract.
UPDATE "data_import_batch"
SET mapping = mapping - '_upsertKey'
WHERE mapping ? '_upsertKey';
