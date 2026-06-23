-- DropIndex
DROP INDEX "beneficiary_email_trgm_idx";

-- DropIndex
DROP INDEX "beneficiary_first_name_trgm_idx";

-- DropIndex
DROP INDEX "beneficiary_last_name_trgm_idx";

-- DropIndex
DROP INDEX "beneficiary_username_trgm_idx";

-- DropIndex
DROP INDEX "dms_name_trgm_idx";

-- DropIndex
DROP INDEX "form_definition_name_trgm_idx";

-- DropIndex
DROP INDEX "form_definition_slug_trgm_idx";

-- DropIndex
DROP INDEX "office_code_trgm_idx";

-- DropIndex
DROP INDEX "office_name_trgm_idx";

-- DropIndex
DROP INDEX "report_template_v2_name_trgm_idx";

-- DropIndex
DROP INDEX "report_template_v2_slug_trgm_idx";

-- DropIndex
DROP INDEX "user_email_trgm_idx";

-- DropIndex
DROP INDEX "user_first_name_trgm_idx";

-- DropIndex
DROP INDEX "user_last_name_trgm_idx";

-- DropIndex
DROP INDEX "user_username_trgm_idx";

-- AlterTable
ALTER TABLE "beneficiary_form_assignment" ADD COLUMN     "approval_required" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "approved_at" TIMESTAMP(0),
ADD COLUMN     "approved_by" VARCHAR(50),
ADD COLUMN     "approver_roles" JSONB,
ADD COLUMN     "form_status" VARCHAR(30),
ADD COLUMN     "rejection_reason" TEXT;

-- AlterTable
ALTER TABLE "form_definition" ADD COLUMN     "approval_required" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "approver_roles" JSONB;

-- CreateIndex
CREATE INDEX "beneficiary_form_assignment_form_status_idx" ON "beneficiary_form_assignment"("form_status");

-- AddForeignKey
ALTER TABLE "beneficiary_form_assignment" ADD CONSTRAINT "beneficiary_form_assignment_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
