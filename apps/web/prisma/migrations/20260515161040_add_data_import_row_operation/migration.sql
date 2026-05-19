-- DropForeignKey
ALTER TABLE "data_import_row" DROP CONSTRAINT "data_import_row_batch_id_fkey";

-- DropForeignKey
ALTER TABLE "form_access_token" DROP CONSTRAINT "form_access_token_created_by_fkey";

-- DropForeignKey
ALTER TABLE "form_access_token" DROP CONSTRAINT "form_access_token_form_standalone_id_fkey";

-- DropForeignKey
ALTER TABLE "form_assignment" DROP CONSTRAINT "form_assignment_assigned_by_fkey";

-- DropForeignKey
ALTER TABLE "form_assignment" DROP CONSTRAINT "form_assignment_marketplace_id_fkey";

-- DropForeignKey
ALTER TABLE "form_definition_h" DROP CONSTRAINT "form_definition_h_created_by_fkey";

-- DropForeignKey
ALTER TABLE "form_definition_h" DROP CONSTRAINT "form_definition_h_form_definition_id_fkey";

-- DropForeignKey
ALTER TABLE "form_field_config" DROP CONSTRAINT "form_field_config_form_definition_id_fkey";

-- DropForeignKey
ALTER TABLE "form_field_override" DROP CONSTRAINT "form_field_override_form_definition_id_fkey";

-- DropForeignKey
ALTER TABLE "form_field_override" DROP CONSTRAINT "form_field_override_office_id_fkey";

-- DropForeignKey
ALTER TABLE "form_marketplace" DROP CONSTRAINT "form_marketplace_ai_duplicate_of_fkey";

-- DropForeignKey
ALTER TABLE "form_marketplace" DROP CONSTRAINT "form_marketplace_form_definition_id_fkey";

-- DropForeignKey
ALTER TABLE "form_marketplace" DROP CONSTRAINT "form_marketplace_published_by_fkey";

-- DropForeignKey
ALTER TABLE "form_page" DROP CONSTRAINT "form_page_created_by_fkey";

-- DropForeignKey
ALTER TABLE "form_page" DROP CONSTRAINT "form_page_form_standalone_id_fkey";

-- DropForeignKey
ALTER TABLE "form_placement" DROP CONSTRAINT "form_placement_form_standalone_id_fkey";

-- DropForeignKey
ALTER TABLE "form_relation" DROP CONSTRAINT "form_relation_form_definition_id_fkey";

-- DropForeignKey
ALTER TABLE "form_schema_draft" DROP CONSTRAINT "form_schema_draft_created_by_fkey";

-- DropForeignKey
ALTER TABLE "form_standalone" DROP CONSTRAINT "form_standalone_created_by_fkey";

-- DropForeignKey
ALTER TABLE "form_standalone" DROP CONSTRAINT "form_standalone_form_definition_id_fkey";

-- DropForeignKey
ALTER TABLE "person_account" DROP CONSTRAINT "person_account_beneficiary_id_fkey";

-- DropForeignKey
ALTER TABLE "person_account_magic_link" DROP CONSTRAINT "person_account_magic_link_person_account_id_fkey";

-- DropForeignKey
ALTER TABLE "person_account_otp" DROP CONSTRAINT "person_account_otp_person_account_id_fkey";

-- DropForeignKey
ALTER TABLE "report_subreport" DROP CONSTRAINT "report_subreport_child_id_fkey";

-- DropForeignKey
ALTER TABLE "report_subreport" DROP CONSTRAINT "report_subreport_parent_id_fkey";

-- DropForeignKey
ALTER TABLE "retention_audit_log" DROP CONSTRAINT "retention_audit_log_policy_id_fkey";

-- DropIndex
DROP INDEX "form_definition_h_version_idx";

-- DropIndex
DROP INDEX "form_marketplace_tags_gin_idx";

-- DropIndex
DROP INDEX "retention_audit_log_ran_at_idx";

-- AlterTable
ALTER TABLE "anonymizer_log" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "fields_redacted" DROP DEFAULT;

-- AlterTable
ALTER TABLE "data_import_batch" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "data_import_row" ADD COLUMN     "operation" VARCHAR(10) NOT NULL DEFAULT 'CREATE',
ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "entity_version_log" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "form_access_token" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "form_assignment" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "form_definition_h" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "form_field_config" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "form_field_override" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "form_marketplace" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "tags" DROP DEFAULT;

-- AlterTable
ALTER TABLE "form_page" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "form_placement" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "form_relation" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "form_schema_draft" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "form_standalone" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "person_account" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "person_account_magic_link" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "person_account_otp" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "report_subreport" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "retention_audit_log" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "retention_policy" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "sync_conflict" ALTER COLUMN "id" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "retention_audit_log_ran_at_idx" ON "retention_audit_log"("ran_at" DESC);

-- AddForeignKey
ALTER TABLE "form_definition_h" ADD CONSTRAINT "form_definition_h_form_definition_id_fkey" FOREIGN KEY ("form_definition_id") REFERENCES "form_definition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_definition_h" ADD CONSTRAINT "form_definition_h_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_field_override" ADD CONSTRAINT "form_field_override_form_definition_id_fkey" FOREIGN KEY ("form_definition_id") REFERENCES "form_definition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_relation" ADD CONSTRAINT "form_relation_form_definition_id_fkey" FOREIGN KEY ("form_definition_id") REFERENCES "form_definition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_field_config" ADD CONSTRAINT "form_field_config_form_definition_id_fkey" FOREIGN KEY ("form_definition_id") REFERENCES "form_definition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_marketplace" ADD CONSTRAINT "form_marketplace_form_definition_id_fkey" FOREIGN KEY ("form_definition_id") REFERENCES "form_definition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_marketplace" ADD CONSTRAINT "form_marketplace_published_by_fkey" FOREIGN KEY ("published_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_marketplace" ADD CONSTRAINT "form_marketplace_ai_duplicate_of_fkey" FOREIGN KEY ("ai_duplicate_of") REFERENCES "form_marketplace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_assignment" ADD CONSTRAINT "form_assignment_marketplace_id_fkey" FOREIGN KEY ("marketplace_id") REFERENCES "form_marketplace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_assignment" ADD CONSTRAINT "form_assignment_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_standalone" ADD CONSTRAINT "form_standalone_form_definition_id_fkey" FOREIGN KEY ("form_definition_id") REFERENCES "form_definition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_standalone" ADD CONSTRAINT "form_standalone_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_placement" ADD CONSTRAINT "form_placement_form_standalone_id_fkey" FOREIGN KEY ("form_standalone_id") REFERENCES "form_standalone"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_page" ADD CONSTRAINT "form_page_form_standalone_id_fkey" FOREIGN KEY ("form_standalone_id") REFERENCES "form_standalone"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_page" ADD CONSTRAINT "form_page_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_access_token" ADD CONSTRAINT "form_access_token_form_standalone_id_fkey" FOREIGN KEY ("form_standalone_id") REFERENCES "form_standalone"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_access_token" ADD CONSTRAINT "form_access_token_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_schema_draft" ADD CONSTRAINT "form_schema_draft_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retention_audit_log" ADD CONSTRAINT "retention_audit_log_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "retention_policy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_import_row" ADD CONSTRAINT "data_import_row_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "data_import_batch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_subreport" ADD CONSTRAINT "report_subreport_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "report_template"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_subreport" ADD CONSTRAINT "report_subreport_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "report_template"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person_account" ADD CONSTRAINT "person_account_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person_account_magic_link" ADD CONSTRAINT "person_account_magic_link_person_account_id_fkey" FOREIGN KEY ("person_account_id") REFERENCES "person_account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person_account_otp" ADD CONSTRAINT "person_account_otp_person_account_id_fkey" FOREIGN KEY ("person_account_id") REFERENCES "person_account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "anonymizer_log_created_idx" RENAME TO "anonymizer_log_created_at_idx";

-- RenameIndex
ALTER INDEX "anonymizer_log_entity_idx" RENAME TO "anonymizer_log_entity_type_entity_id_idx";

-- RenameIndex
ALTER INDEX "data_import_batch_created_idx" RENAME TO "data_import_batch_created_at_idx";

-- RenameIndex
ALTER INDEX "data_import_batch_user_idx" RENAME TO "data_import_batch_user_id_idx";

-- RenameIndex
ALTER INDEX "data_import_row_batch_idx" RENAME TO "data_import_row_batch_id_idx";

-- RenameIndex
ALTER INDEX "form_access_token_hash_idx" RENAME TO "form_access_token_token_hash_key";

-- RenameIndex
ALTER INDEX "person_account_magic_link_token_idx" RENAME TO "person_account_magic_link_token_hash_key";

-- RenameIndex
ALTER INDEX "report_subreport_parent_idx" RENAME TO "report_subreport_parent_id_idx";

-- RenameIndex
ALTER INDEX "retention_audit_log_policy_idx" RENAME TO "retention_audit_log_policy_id_idx";
