-- AlterTable
ALTER TABLE "alert" ADD COLUMN     "entity_id" VARCHAR(50),
ADD COLUMN     "entity_model" VARCHAR(50);

-- AlterTable
ALTER TABLE "beneficiary" ADD COLUMN     "profile_photo_dms_id" VARCHAR(50),
ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "beneficiary_note" (
    "id" VARCHAR(50) NOT NULL,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "color" VARCHAR(20) NOT NULL DEFAULT 'yellow',
    "x" INTEGER NOT NULL DEFAULT 40,
    "y" INTEGER NOT NULL DEFAULT 40,
    "w" INTEGER NOT NULL DEFAULT 230,
    "h" INTEGER NOT NULL DEFAULT 165,
    "z_index" INTEGER NOT NULL DEFAULT 1,
    "created_by" VARCHAR(50),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "beneficiary_note_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "beneficiary_note_beneficiary_id_soft_delete_idx" ON "beneficiary_note"("beneficiary_id", "soft_delete");

-- CreateIndex
CREATE INDEX "alert_entity_idx" ON "alert"("entity_model", "entity_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "beneficiary_note" ADD CONSTRAINT "beneficiary_note_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beneficiary_note" ADD CONSTRAINT "beneficiary_note_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
