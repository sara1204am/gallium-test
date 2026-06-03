-- DropIndex
DROP INDEX "bug_report_embedding_hnsw_idx";

-- AlterTable
ALTER TABLE "bug_report" ALTER COLUMN "updated_at" DROP DEFAULT;

-- CreateTable
CREATE TABLE "report_document_import" (
    "id" VARCHAR(50) NOT NULL,
    "owner_id" VARCHAR(50) NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "format" VARCHAR(20) NOT NULL,
    "source_key" VARCHAR(500) NOT NULL,
    "pdf_key" VARCHAR(500),
    "job_id" VARCHAR(80),
    "spec_json" JSONB,
    "error_message" TEXT,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "report_document_import_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "report_document_import_owner_id_idx" ON "report_document_import"("owner_id");
