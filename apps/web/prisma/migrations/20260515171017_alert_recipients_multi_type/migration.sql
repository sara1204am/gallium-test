/*
  Warnings:

  - You are about to drop the column `assigned_to` on the `alert` table. All the data in the column will be lost.
  - You are about to drop the column `assigned_type` on the `alert` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "alert" DROP COLUMN "assigned_to",
DROP COLUMN "assigned_type";

-- CreateTable
CREATE TABLE "alert_recipient" (
    "id" VARCHAR(50) NOT NULL,
    "alert_id" VARCHAR(50) NOT NULL,
    "recipient_type" VARCHAR(20) NOT NULL,
    "recipient_id" VARCHAR(50),

    CONSTRAINT "alert_recipient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "alert_recipient_alert_id_idx" ON "alert_recipient"("alert_id");

-- CreateIndex
CREATE UNIQUE INDEX "alert_recipient_alert_id_recipient_type_recipient_id_key" ON "alert_recipient"("alert_id", "recipient_type", "recipient_id");

-- AddForeignKey
ALTER TABLE "alert_recipient" ADD CONSTRAINT "alert_recipient_alert_id_fkey" FOREIGN KEY ("alert_id") REFERENCES "alert"("id") ON DELETE CASCADE ON UPDATE CASCADE;
