-- AlterTable
ALTER TABLE "user" ADD COLUMN     "first_login_completed_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "staff_consent_agreement" (
    "id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "version" VARCHAR(20) NOT NULL DEFAULT '1.0',
    "accepted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_address" VARCHAR(45),
    "user_agent" TEXT,

    CONSTRAINT "staff_consent_agreement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "staff_consent_agreement_user_id_idx" ON "staff_consent_agreement"("user_id");

-- AddForeignKey
ALTER TABLE "staff_consent_agreement" ADD CONSTRAINT "staff_consent_agreement_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
