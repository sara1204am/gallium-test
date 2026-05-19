-- CreateTable
CREATE TABLE "beneficiary" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "first_name" VARCHAR(255),
    "last_name" VARCHAR(255),
    "email" VARCHAR(254),
    "username" VARCHAR(255),
    "password" VARCHAR(255),
    "gender_ct" VARCHAR(50),
    "grade_level" VARCHAR(50),
    "city_ct" VARCHAR(100),
    "teacher_ct" VARCHAR(255),
    "birth_date" DATE,
    "photo" VARCHAR(2048),
    "object_field" JSONB,
    "status" VARCHAR(50) DEFAULT 'active',
    "soft_delete" BOOLEAN DEFAULT false,
    "office_id" VARCHAR(50),

    CONSTRAINT "beneficiary_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "beneficiary_email_idx" ON "beneficiary"("email");

-- CreateIndex
CREATE INDEX "beneficiary_office_id_idx" ON "beneficiary"("office_id");

-- CreateIndex
CREATE INDEX "beneficiary_status_idx" ON "beneficiary"("status");

-- CreateIndex
CREATE INDEX "beneficiary_soft_delete_idx" ON "beneficiary"("soft_delete");

-- AddForeignKey
ALTER TABLE "beneficiary" ADD CONSTRAINT "beneficiary_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "office"("id") ON DELETE SET NULL ON UPDATE CASCADE;
