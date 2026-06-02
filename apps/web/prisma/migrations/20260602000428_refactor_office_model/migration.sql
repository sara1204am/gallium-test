/*
  Warnings:

  - You are about to drop the column `object_field` on the `office` table. All the data in the column will be lost.
  - The `type_id` column on the `office` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `hours` column on the `office` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - You are about to drop the `office_ai_settings` table. If the table is not empty, all the data it contains will be lost.
  - Made the column `soft_delete` on table `office` required. This step will fail if there are existing NULL values in that column.
  - Made the column `status` on table `office` required. This step will fail if there are existing NULL values in that column.

*/
-- CreateEnum
CREATE TYPE "OfficeType" AS ENUM ('HQ', 'REGIONAL_OFFICE', 'HOSPITAL', 'CLINIC', 'PHARMACY', 'LABORATORY', 'ADMINISTRATIVE', 'WAREHOUSE', 'FIELD_OFFICE', 'OTHER');

-- DropForeignKey
ALTER TABLE "office_ai_settings" DROP CONSTRAINT "office_ai_settings_cap_key_fkey";

-- Backfill NULLs before enforcing NOT NULL (defensive; DB defaults normally already set these).
UPDATE "office" SET "soft_delete" = false WHERE "soft_delete" IS NULL;
UPDATE "office" SET "status" = true WHERE "status" IS NULL;

-- NOTE: type_id (VarChar -> OfficeType enum) and hours (VarChar(50) -> JSONB) are dropped and
-- recreated. Existing values in the dev DB are all NULL, so no data is lost. A USING cast was
-- intentionally NOT used because legacy free-text type_id values would fail an enum cast.

-- AlterTable
ALTER TABLE "office" DROP COLUMN "object_field",
ADD COLUMN     "address_city" VARCHAR(100),
ADD COLUMN     "address_country" VARCHAR(100),
ADD COLUMN     "address_postal_code" VARCHAR(20),
ADD COLUMN     "address_street" VARCHAR(200),
DROP COLUMN "type_id",
ADD COLUMN     "type_id" "OfficeType",
DROP COLUMN "hours",
ADD COLUMN     "hours" JSONB,
ALTER COLUMN "soft_delete" SET NOT NULL,
ALTER COLUMN "status" SET NOT NULL;

-- DropTable
DROP TABLE "office_ai_settings";

-- CreateIndex
CREATE INDEX "office_type_id" ON "office"("type_id");
