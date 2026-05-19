/*
  Warnings:

  - Made the column `created_at` on table `dms_chunk` required. This step will fail if there are existing NULL values in that column.
  - Made the column `created_at` on table `library_chunk` required. This step will fail if there are existing NULL values in that column.
  - Made the column `created_at` on table `search_index` required. This step will fail if there are existing NULL values in that column.
  - Made the column `updated_at` on table `search_index` required. This step will fail if there are existing NULL values in that column.

*/
-- DropIndex
DROP INDEX "dms_chunk_embedding_idx";

-- DropIndex
DROP INDEX "library_embedding_idx";

-- DropIndex
DROP INDEX "library_chunk_embedding_idx";

-- DropIndex
DROP INDEX "search_index_embedding_idx";

-- AlterTable
ALTER TABLE "dms_chunk" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "created_at" SET NOT NULL;

-- AlterTable
ALTER TABLE "library_chunk" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "created_at" SET NOT NULL;

-- AlterTable
ALTER TABLE "search_index" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "created_at" SET NOT NULL,
ALTER COLUMN "updated_at" SET NOT NULL;

-- CreateTable
CREATE TABLE "office_ai_settings" (
    "id" VARCHAR(50) NOT NULL,
    "office_id" VARCHAR(50),
    "cap_key" VARCHAR(64) NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "updated_by" VARCHAR(50) NOT NULL,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "office_ai_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "office_ai_settings_cap_key_idx" ON "office_ai_settings"("cap_key");

-- CreateIndex
CREATE UNIQUE INDEX "office_ai_settings_office_id_cap_key_key" ON "office_ai_settings"("office_id", "cap_key");

-- AddForeignKey
ALTER TABLE "office_ai_settings" ADD CONSTRAINT "office_ai_settings_cap_key_fkey" FOREIGN KEY ("cap_key") REFERENCES "ai_capability"("key") ON DELETE CASCADE ON UPDATE CASCADE;
