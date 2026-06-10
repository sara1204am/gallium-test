-- Unify staff + subject consent into a single versioned, multi-language module.
-- Drop & reseed (dev DB): legacy acceptance/audit rows are discarded by design.

-- DropTable (legacy consent tables; CASCADE removes their FK constraints)
DROP TABLE IF EXISTS "subject_consent_acceptance" CASCADE;
DROP TABLE IF EXISTS "subject_consent_translation" CASCADE;
DROP TABLE IF EXISTS "subject_consent_agreement" CASCADE;
DROP TABLE IF EXISTS "staff_consent_agreement" CASCADE;

-- CreateEnum
CREATE TYPE "ConsentAudience" AS ENUM ('staff', 'subject');

-- CreateTable
CREATE TABLE "consent_agreement" (
    "id" VARCHAR(50) NOT NULL,
    "version_id" VARCHAR(50) NOT NULL,
    "audience" "ConsentAudience" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMP(3),
    "parent_id" VARCHAR(50),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by_id" VARCHAR(50) NOT NULL,

    CONSTRAINT "consent_agreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_translation" (
    "id" VARCHAR(50) NOT NULL,
    "agreement_id" VARCHAR(50) NOT NULL,
    "lang" VARCHAR(10) NOT NULL,
    "default_lang" BOOLEAN NOT NULL DEFAULT false,
    "title" VARCHAR(200) NOT NULL,
    "content" TEXT NOT NULL,

    CONSTRAINT "consent_translation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_acceptance" (
    "id" VARCHAR(50) NOT NULL,
    "agreement_id" VARCHAR(50) NOT NULL,
    "translation_id" VARCHAR(50) NOT NULL,
    "subject_type" VARCHAR(20) NOT NULL,
    "subject_id" VARCHAR(50) NOT NULL,
    "accepted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" VARCHAR(50),

    CONSTRAINT "consent_acceptance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "consent_agreement_version_id_key" ON "consent_agreement"("version_id");

-- CreateIndex
CREATE INDEX "consent_agreement_audience_is_active_idx" ON "consent_agreement"("audience", "is_active");

-- CreateIndex
CREATE INDEX "consent_translation_agreement_id_idx" ON "consent_translation"("agreement_id");

-- CreateIndex
CREATE UNIQUE INDEX "consent_translation_agreement_id_lang_key" ON "consent_translation"("agreement_id", "lang");

-- CreateIndex
CREATE INDEX "consent_acceptance_subject_type_subject_id_idx" ON "consent_acceptance"("subject_type", "subject_id");

-- CreateIndex
CREATE INDEX "consent_acceptance_agreement_id_accepted_at_idx" ON "consent_acceptance"("agreement_id", "accepted_at");

-- CreateIndex
CREATE UNIQUE INDEX "consent_acceptance_identity_uq" ON "consent_acceptance"("subject_type", "subject_id", "agreement_id", "translation_id");

-- AddForeignKey
ALTER TABLE "consent_agreement" ADD CONSTRAINT "consent_agreement_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "consent_agreement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_agreement" ADD CONSTRAINT "consent_agreement_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_translation" ADD CONSTRAINT "consent_translation_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "consent_agreement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_acceptance" ADD CONSTRAINT "consent_acceptance_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "consent_agreement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_acceptance" ADD CONSTRAINT "consent_acceptance_translation_id_fkey" FOREIGN KEY ("translation_id") REFERENCES "consent_translation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
