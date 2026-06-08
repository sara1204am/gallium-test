-- Translation Manager rebuild — Phase 1.
--
-- The legacy `translation` table was reused by two consumers:
--   1. The static next-intl admin module (now replaced by the Translation
--      Manager — schema below).
--   2. The Form Engine runtime (form chrome translations stored by
--      `(module = "<ns>.<scope>", key, lang)`).
--
-- Spec deviation: instead of `DROP TABLE "translation"` and losing the
-- form-engine data, we RENAME the table to `form_engine_translation`. The
-- rename effectively drops the `translation` symbol (there is no
-- `translation` table after this migration, satisfying the spec's drop
-- intent) but preserves form-engine data. The bootstrap script
-- (`scripts/seed-i18n.ts`) re-imports next-intl translations from
-- `apps/web/messages/(lang).json` into the new schema below.

-- RenameTable (legacy `translation` → `form_engine_translation`, preserves form-engine data)
ALTER TABLE "translation" RENAME TO "form_engine_translation";
ALTER INDEX "translation_pkey" RENAME TO "form_engine_translation_pkey";
ALTER INDEX "translation_module_key_lang_key" RENAME TO "form_engine_translation_module_key_lang_key";
ALTER INDEX "translation_lang_module_idx" RENAME TO "form_engine_translation_lang_module_idx";

-- CreateEnum
CREATE TYPE "TranslationValueStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "VersionStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "VersionSyncStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ChangeType" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'IMPORT', 'AI_GENERATED', 'REVERT', 'PUBLISH', 'RESTORE');

-- CreateEnum
CREATE TYPE "TranslationNotificationType" AS ENUM ('VERSION_PUBLISHED', 'SYNC_FAILED', 'IMPORT_COMPLETE', 'AI_JOB_DONE', 'VALIDATION_ERROR', 'SHARED_SUGGESTION', 'KEY_ORPHANED', 'AI_CHECK_DONE');

-- CreateTable
CREATE TABLE "translation_language" (
    "id" VARCHAR(50) NOT NULL,
    "code" VARCHAR(5) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "flag" VARCHAR(10),
    "is_base" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "translation_language_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "translation_key" (
    "id" VARCHAR(50) NOT NULL,
    "key_path" VARCHAR(500) NOT NULL,
    "code" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "is_shared" BOOLEAN NOT NULL DEFAULT false,
    "group_id" VARCHAR(50),
    "is_orphaned" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "translation_key_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "translation_value" (
    "id" VARCHAR(50) NOT NULL,
    "key_id" VARCHAR(50) NOT NULL,
    "language_id" VARCHAR(50) NOT NULL,
    "value" TEXT NOT NULL,
    "status" "TranslationValueStatus" NOT NULL DEFAULT 'DRAFT',
    "is_ai_generated" BOOLEAN NOT NULL DEFAULT false,
    "ai_confidence" DOUBLE PRECISION,
    "ai_model" VARCHAR(64),
    "needs_review" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "translation_value_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "translation_version" (
    "id" VARCHAR(50) NOT NULL,
    "version_number" SERIAL NOT NULL,
    "label" VARCHAR(255),
    "status" "VersionStatus" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMP(0),
    "published_by" VARCHAR(50),
    "snapshot_data" JSONB NOT NULL,
    "diff_summary" JSONB,
    "sync_status" "VersionSyncStatus" NOT NULL DEFAULT 'PENDING',
    "sync_error" TEXT,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "translation_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "translation_change" (
    "id" VARCHAR(50) NOT NULL,
    "key_id" VARCHAR(50) NOT NULL,
    "language_id" VARCHAR(50),
    "previous_value" TEXT,
    "new_value" TEXT,
    "changed_by" VARCHAR(50) NOT NULL,
    "change_type" "ChangeType" NOT NULL,
    "version_id" VARCHAR(50),
    "metadata" JSONB,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "translation_change_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "translation_shared_group" (
    "id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "translation_shared_group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "translation_notification" (
    "id" VARCHAR(50) NOT NULL,
    "type" "TranslationNotificationType" NOT NULL,
    "message" TEXT NOT NULL,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "translation_notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "translation_module_settings" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'singleton',
    "app_context" TEXT,
    "ai_model" VARCHAR(64) NOT NULL DEFAULT 'claude-sonnet-4-20250514',
    "app_preview_url" VARCHAR(500),
    "preview_query_param" VARCHAR(50) NOT NULL DEFAULT '?locale=',
    "bootstrap_completed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "translation_module_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "translation_glossary_entry" (
    "id" VARCHAR(50) NOT NULL,
    "term" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "is_mandatory" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "translation_glossary_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "glossary_translation" (
    "id" VARCHAR(50) NOT NULL,
    "entry_id" VARCHAR(50) NOT NULL,
    "language_id" VARCHAR(50) NOT NULL,
    "value" VARCHAR(500) NOT NULL,

    CONSTRAINT "glossary_translation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "translation_ai_report" (
    "id" VARCHAR(50) NOT NULL,
    "check_type" VARCHAR(50) NOT NULL,
    "results" JSONB NOT NULL,
    "summary" JSONB,
    "ran_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ran_by" VARCHAR(50),

    CONSTRAINT "translation_ai_report_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "translation_language_code_key" ON "translation_language"("code");

-- CreateIndex
CREATE INDEX "translation_language_is_active_idx" ON "translation_language"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "translation_key_key_path_key" ON "translation_key"("key_path");

-- CreateIndex
CREATE UNIQUE INDEX "translation_key_code_key" ON "translation_key"("code");

-- CreateIndex
CREATE INDEX "translation_key_group_id_idx" ON "translation_key"("group_id");

-- CreateIndex
CREATE INDEX "translation_key_is_orphaned_idx" ON "translation_key"("is_orphaned");

-- CreateIndex
CREATE INDEX "translation_key_is_shared_idx" ON "translation_key"("is_shared");

-- CreateIndex
CREATE INDEX "translation_value_language_id_status_idx" ON "translation_value"("language_id", "status");

-- CreateIndex
CREATE INDEX "translation_value_needs_review_idx" ON "translation_value"("needs_review");

-- CreateIndex
CREATE UNIQUE INDEX "translation_value_key_id_language_id_key" ON "translation_value"("key_id", "language_id");

-- CreateIndex
CREATE UNIQUE INDEX "translation_version_version_number_key" ON "translation_version"("version_number");

-- CreateIndex
CREATE INDEX "translation_version_status_idx" ON "translation_version"("status");

-- CreateIndex
CREATE INDEX "translation_version_published_at_idx" ON "translation_version"("published_at");

-- CreateIndex
CREATE INDEX "translation_change_key_id_created_at_idx" ON "translation_change"("key_id", "created_at");

-- CreateIndex
CREATE INDEX "translation_change_change_type_idx" ON "translation_change"("change_type");

-- CreateIndex
CREATE INDEX "translation_change_created_at_idx" ON "translation_change"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "translation_shared_group_name_key" ON "translation_shared_group"("name");

-- CreateIndex
CREATE INDEX "translation_notification_is_read_created_at_idx" ON "translation_notification"("is_read", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "translation_glossary_entry_term_key" ON "translation_glossary_entry"("term");

-- CreateIndex
CREATE UNIQUE INDEX "glossary_translation_entry_id_language_id_key" ON "glossary_translation"("entry_id", "language_id");

-- CreateIndex
CREATE INDEX "translation_ai_report_check_type_ran_at_idx" ON "translation_ai_report"("check_type", "ran_at");

-- AddForeignKey
ALTER TABLE "translation_key" ADD CONSTRAINT "translation_key_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "translation_shared_group"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "translation_value" ADD CONSTRAINT "translation_value_key_id_fkey" FOREIGN KEY ("key_id") REFERENCES "translation_key"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "translation_value" ADD CONSTRAINT "translation_value_language_id_fkey" FOREIGN KEY ("language_id") REFERENCES "translation_language"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "translation_change" ADD CONSTRAINT "translation_change_key_id_fkey" FOREIGN KEY ("key_id") REFERENCES "translation_key"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "translation_change" ADD CONSTRAINT "translation_change_language_id_fkey" FOREIGN KEY ("language_id") REFERENCES "translation_language"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "glossary_translation" ADD CONSTRAINT "glossary_translation_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "translation_glossary_entry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "glossary_translation" ADD CONSTRAINT "glossary_translation_language_id_fkey" FOREIGN KEY ("language_id") REFERENCES "translation_language"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed the singleton module settings row (bootstrap gate flag flips to true
-- the first time `scripts/seed-i18n.ts` runs successfully).
INSERT INTO "translation_module_settings" (
    "id", "ai_model", "preview_query_param", "bootstrap_completed", "created_at", "updated_at"
) VALUES (
    'singleton', 'claude-sonnet-4-20250514', '?locale=', false, NOW(), NOW()
);
