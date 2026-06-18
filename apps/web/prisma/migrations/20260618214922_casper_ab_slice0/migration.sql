-- AlterTable: add case fields to beneficiary
ALTER TABLE "beneficiary" ADD COLUMN "case_type" VARCHAR(50),
ADD COLUMN "case_code" VARCHAR(30),
ADD COLUMN "assigned_worker_id" VARCHAR(50),
ADD COLUMN "referral_date" DATE;

-- CreateIndex: unique case_code
CREATE UNIQUE INDEX "beneficiary_case_code_key" ON "beneficiary"("case_code");

-- CreateIndex: assigned_worker lookup
CREATE INDEX "beneficiary_assigned_worker_idx" ON "beneficiary"("assigned_worker_id");

-- AddForeignKey: assigned worker → user (SET NULL on delete)
ALTER TABLE "beneficiary" ADD CONSTRAINT "beneficiary_assigned_worker_id_fkey" FOREIGN KEY ("assigned_worker_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable: reason codes on center_enrollment
ALTER TABLE "center_enrollment" ADD COLUMN "enrollment_reason_code" VARCHAR(50),
ADD COLUMN "closure_reason_code" VARCHAR(50);

-- AlterTable: delivery fields on activity_event
ALTER TABLE "activity_event" ADD COLUMN "delivery_mode" VARCHAR(40),
ADD COLUMN "location_detail" VARCHAR(200);

-- CreateTable: multi-specialist junction
CREATE TABLE "activity_event_specialist" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "activity_event_id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "is_creator" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "activity_event_specialist_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: specialist user lookup
CREATE INDEX "activity_event_specialist_user_id_idx" ON "activity_event_specialist"("user_id");

-- CreateIndex: unique (event, user) pair
CREATE UNIQUE INDEX "activity_event_specialist_activity_event_id_user_id_key" ON "activity_event_specialist"("activity_event_id", "user_id");

-- AddForeignKey: activity_event_specialist → activity_event (CASCADE)
ALTER TABLE "activity_event_specialist" ADD CONSTRAINT "activity_event_specialist_activity_event_id_fkey" FOREIGN KEY ("activity_event_id") REFERENCES "activity_event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: activity_event_specialist → user (CASCADE)
ALTER TABLE "activity_event_specialist" ADD CONSTRAINT "activity_event_specialist_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: beneficiary contacts / family
CREATE TABLE "beneficiary_contact" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "relationship" VARCHAR(50) NOT NULL,
    "primary_contact" BOOLEAN NOT NULL DEFAULT false,
    "phone" VARCHAR(50),
    "email" VARCHAR(100),
    "notes" TEXT,
    "created_by" VARCHAR(50),

    CONSTRAINT "beneficiary_contact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: beneficiary + soft_delete covering index
CREATE INDEX "beneficiary_contact_beneficiary_id_soft_delete_idx" ON "beneficiary_contact"("beneficiary_id", "soft_delete");

-- AddForeignKey: beneficiary_contact → beneficiary (CASCADE)
ALTER TABLE "beneficiary_contact" ADD CONSTRAINT "beneficiary_contact_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;
