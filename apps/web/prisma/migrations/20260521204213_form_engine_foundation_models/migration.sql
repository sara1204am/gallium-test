-- DropIndex
DROP INDEX "bug_report_embedding_hnsw_idx";

-- AlterTable
ALTER TABLE "bug_report" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "catalog" ADD COLUMN     "project_id" VARCHAR(50),
ADD COLUMN     "scope" VARCHAR(20) NOT NULL DEFAULT 'global';

-- AlterTable
ALTER TABLE "form_engine_workbench_form" ADD COLUMN     "pdf_settings" JSONB;

-- AlterTable
ALTER TABLE "form_response" ADD COLUMN     "record_id" VARCHAR(50),
ADD COLUMN     "record_model" VARCHAR(50),
ADD COLUMN     "schema_version" INTEGER,
ADD COLUMN     "status" VARCHAR(20) NOT NULL DEFAULT 'submitted';

-- CreateTable
CREATE TABLE "form_field_value" (
    "id" VARCHAR(50) NOT NULL,
    "response_id" VARCHAR(50) NOT NULL,
    "record_id" VARCHAR(50),
    "form_id" VARCHAR(50) NOT NULL,
    "field_key" VARCHAR(100) NOT NULL,
    "uid" VARCHAR(50),
    "code" VARCHAR(200),
    "value_text" TEXT,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "form_field_value_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_definition_version" (
    "id" VARCHAR(50) NOT NULL,
    "form_id" VARCHAR(50) NOT NULL,
    "version" INTEGER NOT NULL,
    "schema" JSONB NOT NULL,
    "catalogs" JSONB NOT NULL DEFAULT '{}',
    "columns" JSONB NOT NULL DEFAULT '[]',
    "published_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_by" VARCHAR(50),

    CONSTRAINT "form_definition_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beneficiary_form_assignment" (
    "id" VARCHAR(50) NOT NULL,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "form_definition_id" VARCHAR(50) NOT NULL,
    "assigned_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assigned_by" VARCHAR(50),
    "due_at" TIMESTAMP(0),
    "completed_at" TIMESTAMP(0),
    "status" VARCHAR(30) NOT NULL DEFAULT 'pending',
    "note" TEXT,

    CONSTRAINT "beneficiary_form_assignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "form_field_value_record_form_idx" ON "form_field_value"("record_id", "form_id");

-- CreateIndex
CREATE INDEX "form_field_value_form_field_code_idx" ON "form_field_value"("form_id", "field_key", "code");

-- CreateIndex
CREATE INDEX "form_field_value_form_field_uid_idx" ON "form_field_value"("form_id", "field_key", "uid");

-- CreateIndex
CREATE INDEX "form_definition_version_form_idx" ON "form_definition_version"("form_id");

-- CreateIndex
CREATE UNIQUE INDEX "form_definition_version_form_id_version_key" ON "form_definition_version"("form_id", "version");

-- CreateIndex
CREATE INDEX "beneficiary_form_assignment_beneficiary_idx" ON "beneficiary_form_assignment"("beneficiary_id");

-- CreateIndex
CREATE INDEX "beneficiary_form_assignment_form_idx" ON "beneficiary_form_assignment"("form_definition_id");

-- CreateIndex
CREATE INDEX "beneficiary_form_assignment_status_due_idx" ON "beneficiary_form_assignment"("status", "due_at");

-- CreateIndex
CREATE INDEX "catalog_scope_project_idx" ON "catalog"("scope", "project_id");

-- CreateIndex
CREATE INDEX "form_response_record_idx" ON "form_response"("record_model", "record_id");

-- CreateIndex
CREATE INDEX "form_response_status_idx" ON "form_response"("status");

-- AddForeignKey
ALTER TABLE "form_field_value" ADD CONSTRAINT "form_field_value_response_id_fkey" FOREIGN KEY ("response_id") REFERENCES "form_response"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beneficiary_form_assignment" ADD CONSTRAINT "beneficiary_form_assignment_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beneficiary_form_assignment" ADD CONSTRAINT "beneficiary_form_assignment_form_definition_id_fkey" FOREIGN KEY ("form_definition_id") REFERENCES "form_definition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
