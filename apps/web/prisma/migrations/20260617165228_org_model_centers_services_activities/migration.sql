/*
  Warnings:

  - The primary key for the `session` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - You are about to alter the column `id` on the `session` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(50)`.
  - You are about to alter the column `family_id` on the `session` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(50)`.
  - You are about to alter the column `user_id` on the `session` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(50)`.
  - You are about to alter the column `beneficiary_id` on the `session` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(50)`.
  - You are about to alter the column `user_agent` on the `session` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(500)`.
  - You are about to alter the column `ip_hash` on the `session` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(64)`.
  - You are about to alter the column `revoked_reason` on the `session` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(50)`.

*/
-- DropForeignKey
ALTER TABLE "session" DROP CONSTRAINT "session_beneficiary_id_fkey";

-- DropForeignKey
ALTER TABLE "session" DROP CONSTRAINT "session_user_id_fkey";

-- AlterTable
ALTER TABLE "session" DROP CONSTRAINT "session_pkey",
ALTER COLUMN "id" SET DATA TYPE VARCHAR(50),
ALTER COLUMN "family_id" SET DATA TYPE VARCHAR(50),
ALTER COLUMN "user_id" SET DATA TYPE VARCHAR(50),
ALTER COLUMN "beneficiary_id" SET DATA TYPE VARCHAR(50),
ALTER COLUMN "user_agent" SET DATA TYPE VARCHAR(500),
ALTER COLUMN "ip_hash" SET DATA TYPE VARCHAR(64),
ALTER COLUMN "revoked_reason" SET DATA TYPE VARCHAR(50),
ADD CONSTRAINT "session_pkey" PRIMARY KEY ("id");

-- CreateTable
CREATE TABLE "center" (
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

    CONSTRAINT "center_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service" (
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

    CONSTRAINT "service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity" (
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

    CONSTRAINT "activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "center_service" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "center_id" VARCHAR(50) NOT NULL,
    "service_id" VARCHAR(50) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "center_service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_activity" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "service_id" VARCHAR(50) NOT NULL,
    "activity_id" VARCHAR(50) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "service_activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "office_center" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "center_id" VARCHAR(50) NOT NULL,
    "office_id" VARCHAR(50) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "office_center_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "center_code_key" ON "center"("code");

-- CreateIndex
CREATE INDEX "center_code_idx" ON "center"("code");

-- CreateIndex
CREATE UNIQUE INDEX "service_code_key" ON "service"("code");

-- CreateIndex
CREATE INDEX "service_code_idx" ON "service"("code");

-- CreateIndex
CREATE UNIQUE INDEX "activity_code_key" ON "activity"("code");

-- CreateIndex
CREATE INDEX "activity_code_idx" ON "activity"("code");

-- CreateIndex
CREATE INDEX "center_service_center_id_idx" ON "center_service"("center_id");

-- CreateIndex
CREATE INDEX "center_service_service_id_idx" ON "center_service"("service_id");

-- CreateIndex
CREATE UNIQUE INDEX "center_service_center_id_service_id_key" ON "center_service"("center_id", "service_id");

-- CreateIndex
CREATE INDEX "service_activity_service_id_idx" ON "service_activity"("service_id");

-- CreateIndex
CREATE INDEX "service_activity_activity_id_idx" ON "service_activity"("activity_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_activity_service_id_activity_id_key" ON "service_activity"("service_id", "activity_id");

-- CreateIndex
CREATE INDEX "office_center_center_id_idx" ON "office_center"("center_id");

-- CreateIndex
CREATE INDEX "office_center_office_id_idx" ON "office_center"("office_id");

-- CreateIndex
CREATE UNIQUE INDEX "office_center_center_id_office_id_key" ON "office_center"("center_id", "office_id");

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "center_service" ADD CONSTRAINT "center_service_center_id_fkey" FOREIGN KEY ("center_id") REFERENCES "center"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "center_service" ADD CONSTRAINT "center_service_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_activity" ADD CONSTRAINT "service_activity_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_activity" ADD CONSTRAINT "service_activity_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "office_center" ADD CONSTRAINT "office_center_center_id_fkey" FOREIGN KEY ("center_id") REFERENCES "center"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "office_center" ADD CONSTRAINT "office_center_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "office"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
