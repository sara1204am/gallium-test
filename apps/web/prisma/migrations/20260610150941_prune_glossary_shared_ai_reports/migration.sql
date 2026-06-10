-- AlterEnum
BEGIN;
CREATE TYPE "TranslationNotificationType_new" AS ENUM ('VERSION_PUBLISHED', 'SYNC_FAILED', 'IMPORT_COMPLETE', 'AI_JOB_DONE', 'VALIDATION_ERROR', 'KEY_ORPHANED', 'AI_CHECK_DONE');
ALTER TABLE "translation_notification" ALTER COLUMN "type" TYPE "TranslationNotificationType_new" USING ("type"::text::"TranslationNotificationType_new");
ALTER TYPE "TranslationNotificationType" RENAME TO "TranslationNotificationType_old";
ALTER TYPE "TranslationNotificationType_new" RENAME TO "TranslationNotificationType";
DROP TYPE "public"."TranslationNotificationType_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "glossary_translation" DROP CONSTRAINT "glossary_translation_entry_id_fkey";

-- DropForeignKey
ALTER TABLE "glossary_translation" DROP CONSTRAINT "glossary_translation_language_id_fkey";

-- DropForeignKey
ALTER TABLE "translation_key" DROP CONSTRAINT "translation_key_group_id_fkey";

-- DropIndex
DROP INDEX "translation_key_group_id_idx";

-- DropIndex
DROP INDEX "translation_key_is_shared_idx";

-- AlterTable
ALTER TABLE "translation_key" DROP COLUMN "group_id",
DROP COLUMN "is_shared";

-- DropTable
DROP TABLE "glossary_translation";

-- DropTable
DROP TABLE "translation_ai_report";

-- DropTable
DROP TABLE "translation_glossary_entry";

-- DropTable
DROP TABLE "translation_shared_group";

