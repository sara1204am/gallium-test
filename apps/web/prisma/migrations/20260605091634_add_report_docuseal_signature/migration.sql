-- AlterTable
ALTER TABLE "report_template_v2" ADD COLUMN "requires_docuseal_signature" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "report_signature" (
    "id" VARCHAR(50) NOT NULL,
    "generated_report_id" VARCHAR(50) NOT NULL,
    "template_id" VARCHAR(50) NOT NULL,
    "provider" VARCHAR(30) NOT NULL DEFAULT 'docuseal',
    "submission_id" VARCHAR(100) NOT NULL,
    "submitter_email" VARCHAR(200) NOT NULL,
    "submitter_name" VARCHAR(200) NOT NULL,
    "sign_url" TEXT NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "signed_file_path" TEXT,
    "audit_log_path" TEXT,
    "signed_hash" VARCHAR(64),
    "submission_log" JSONB,
    "error_message" TEXT,
    "created_by" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "report_signature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "report_signature_generated_report_id_key" ON "report_signature"("generated_report_id");

-- CreateIndex
CREATE UNIQUE INDEX "report_signature_submission_id_key" ON "report_signature"("submission_id");

-- CreateIndex
CREATE INDEX "report_signature_template_id_idx" ON "report_signature"("template_id");

-- CreateIndex
CREATE INDEX "report_signature_status_idx" ON "report_signature"("status");

-- CreateIndex
CREATE INDEX "report_signature_created_by_idx" ON "report_signature"("created_by");

-- AddForeignKey
ALTER TABLE "report_signature" ADD CONSTRAINT "report_signature_generated_report_id_fkey" FOREIGN KEY ("generated_report_id") REFERENCES "generated_report"("id") ON DELETE CASCADE ON UPDATE CASCADE;
