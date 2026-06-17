-- AlterTable
ALTER TABLE "beneficiary" ADD COLUMN     "case_archived_at" TIMESTAMP(0),
ADD COLUMN     "case_archived_by" VARCHAR(50),
ADD COLUMN     "case_close_reason" VARCHAR(500),
ADD COLUMN     "case_closed_at" TIMESTAMP(0),
ADD COLUMN     "case_closed_by" VARCHAR(50),
ADD COLUMN     "case_status" VARCHAR(20) DEFAULT 'open';

-- CreateTable
CREATE TABLE "center_enrollment" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "center_id" VARCHAR(50) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'open',
    "enrolled_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enrolled_by" VARCHAR(50),
    "closed_at" TIMESTAMP(0),
    "closed_by" VARCHAR(50),
    "close_reason" VARCHAR(500),
    "recommended_by" VARCHAR(255),
    "notes" TEXT,

    CONSTRAINT "center_enrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enrollment_note" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "enrollment_id" VARCHAR(50) NOT NULL,
    "body" TEXT NOT NULL,
    "created_by" VARCHAR(50),

    CONSTRAINT "enrollment_note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pathway" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "code" VARCHAR(16) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "name_translations" JSONB,
    "description" TEXT,
    "description_translations" JSONB,
    "icon" VARCHAR(100),
    "color" VARCHAR(9),

    CONSTRAINT "pathway_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "engagement" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "pathway_id" VARCHAR(50) NOT NULL,
    "engagement_status" VARCHAR(20) NOT NULL DEFAULT 'open',
    "subscribed_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "subscribed_by" VARCHAR(50),
    "closed_at" TIMESTAMP(0),
    "closed_by" VARCHAR(50),
    "notes" TEXT,

    CONSTRAINT "engagement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "center_enrollment_beneficiary_id_idx" ON "center_enrollment"("beneficiary_id");

-- CreateIndex
CREATE INDEX "center_enrollment_center_id_idx" ON "center_enrollment"("center_id");

-- CreateIndex
CREATE INDEX "center_enrollment_status_idx" ON "center_enrollment"("status");

-- CreateIndex
CREATE INDEX "enrollment_note_enrollment_id_soft_delete_idx" ON "enrollment_note"("enrollment_id", "soft_delete");

-- CreateIndex
CREATE UNIQUE INDEX "pathway_code_key" ON "pathway"("code");

-- CreateIndex
CREATE INDEX "pathway_code_idx" ON "pathway"("code");

-- CreateIndex
CREATE INDEX "engagement_beneficiary_id_idx" ON "engagement"("beneficiary_id");

-- CreateIndex
CREATE INDEX "engagement_pathway_id_idx" ON "engagement"("pathway_id");

-- AddForeignKey
ALTER TABLE "center_enrollment" ADD CONSTRAINT "center_enrollment_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "center_enrollment" ADD CONSTRAINT "center_enrollment_center_id_fkey" FOREIGN KEY ("center_id") REFERENCES "center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollment_note" ADD CONSTRAINT "enrollment_note_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "center_enrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollment_note" ADD CONSTRAINT "enrollment_note_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "engagement" ADD CONSTRAINT "engagement_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "engagement" ADD CONSTRAINT "engagement_pathway_id_fkey" FOREIGN KEY ("pathway_id") REFERENCES "pathway"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
