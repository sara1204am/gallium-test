-- AlterTable
ALTER TABLE "beneficiary" ADD COLUMN     "address_city" VARCHAR(100),
ADD COLUMN     "address_country_ct" VARCHAR(50),
ADD COLUMN     "address_postal_code" VARCHAR(20),
ADD COLUMN     "address_state" VARCHAR(100),
ADD COLUMN     "address_street" VARCHAR(255),
ADD COLUMN     "deletion_requested_at" TIMESTAMP(0),
ADD COLUMN     "education_level_ct" VARCHAR(50),
ADD COLUMN     "email_verified" BOOLEAN DEFAULT false,
ADD COLUMN     "email_verified_at" TIMESTAMP(0),
ADD COLUMN     "failed_login_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "last_failed_login_at" TIMESTAMP(0),
ADD COLUMN     "last_login_at" TIMESTAMP(0),
ADD COLUMN     "locked_until" TIMESTAMP(0),
ADD COLUMN     "marital_status_ct" VARCHAR(50),
ADD COLUMN     "occupation" VARCHAR(120),
ADD COLUMN     "onboarding_completed_at" TIMESTAMP(0),
ADD COLUMN     "password_changed_at" TIMESTAMP(0),
ADD COLUMN     "phone" VARCHAR(50),
ADD COLUMN     "preferred_language" VARCHAR(10) DEFAULT 'en',
ADD COLUMN     "session_version" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "timezone" VARCHAR(64);

-- CreateTable
CREATE TABLE "portal_emergency_contact" (
    "id" VARCHAR(50) NOT NULL,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "relation" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(50) NOT NULL,
    "email" VARCHAR(254),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "portal_emergency_contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_invitation" (
    "id" VARCHAR(50) NOT NULL,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "code_hash" VARCHAR(128) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "expires_at" TIMESTAMP(0) NOT NULL,
    "consumed_at" TIMESTAMP(0),
    "revoked_at" TIMESTAMP(0),
    "created_by_id" VARCHAR(50),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_email_verification" (
    "id" VARCHAR(50) NOT NULL,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "expires_at" TIMESTAMP(0) NOT NULL,
    "consumed_at" TIMESTAMP(0),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_email_verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_password_reset" (
    "id" VARCHAR(50) NOT NULL,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "expires_at" TIMESTAMP(0) NOT NULL,
    "consumed_at" TIMESTAMP(0),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_password_reset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_notification" (
    "id" VARCHAR(50) NOT NULL,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "body" TEXT,
    "link" VARCHAR(255),
    "read_at" TIMESTAMP(0),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_support_ticket" (
    "id" VARCHAR(50) NOT NULL,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "number" SERIAL NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "category_ct" VARCHAR(50),
    "status" VARCHAR(30) NOT NULL DEFAULT 'OPEN',
    "priority" VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
    "unread_by_beneficiary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_support_ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_support_ticket_message" (
    "id" VARCHAR(50) NOT NULL,
    "ticket_id" VARCHAR(50) NOT NULL,
    "author_type" VARCHAR(20) NOT NULL,
    "author_id" VARCHAR(50),
    "author_name" VARCHAR(255),
    "body" TEXT NOT NULL,
    "attachments" JSONB,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_support_ticket_message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_library_item" (
    "id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "type" VARCHAR(20) NOT NULL,
    "category_ct" VARCHAR(50),
    "description" TEXT,
    "url" VARCHAR(2048),
    "dms_id" VARCHAR(50),
    "visibility" VARCHAR(30) NOT NULL DEFAULT 'all_beneficiaries',
    "office_id" VARCHAR(50),
    "published_at" TIMESTAMP(0),
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "portal_library_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_library_favorite" (
    "id" VARCHAR(50) NOT NULL,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "library_item_id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_library_favorite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_certificate" (
    "id" VARCHAR(50) NOT NULL,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "type" VARCHAR(30) NOT NULL,
    "issued_by" VARCHAR(255),
    "dms_id" VARCHAR(50),
    "issued_at" TIMESTAMP(0),
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_certificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_calendar_event" (
    "id" VARCHAR(50) NOT NULL,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "type" VARCHAR(20) NOT NULL,
    "source" VARCHAR(40),
    "starts_at" TIMESTAMP(0) NOT NULL,
    "ends_at" TIMESTAMP(0),
    "location" VARCHAR(255),
    "description" TEXT,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_calendar_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_faq" (
    "id" VARCHAR(50) NOT NULL,
    "category_ct" VARCHAR(50),
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "question_translations" JSONB,
    "answer_translations" JSONB,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "portal_faq_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_assistant_log" (
    "id" VARCHAR(50) NOT NULL,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "prompt" TEXT NOT NULL,
    "response" TEXT,
    "intent" VARCHAR(50),
    "feedback" VARCHAR(10),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_assistant_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "portal_emergency_contact_beneficiary_idx" ON "portal_emergency_contact"("beneficiary_id");

-- CreateIndex
CREATE UNIQUE INDEX "portal_invitation_code_hash_key" ON "portal_invitation"("code_hash");

-- CreateIndex
CREATE INDEX "portal_invitation_beneficiary_idx" ON "portal_invitation"("beneficiary_id");

-- CreateIndex
CREATE INDEX "portal_invitation_expires_idx" ON "portal_invitation"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "portal_email_verification_token_hash_key" ON "portal_email_verification"("token_hash");

-- CreateIndex
CREATE INDEX "portal_email_verification_beneficiary_idx" ON "portal_email_verification"("beneficiary_id");

-- CreateIndex
CREATE INDEX "portal_email_verification_expires_idx" ON "portal_email_verification"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "portal_password_reset_token_hash_key" ON "portal_password_reset"("token_hash");

-- CreateIndex
CREATE INDEX "portal_password_reset_beneficiary_idx" ON "portal_password_reset"("beneficiary_id");

-- CreateIndex
CREATE INDEX "portal_password_reset_expires_idx" ON "portal_password_reset"("expires_at");

-- CreateIndex
CREATE INDEX "portal_notification_beneficiary_created_idx" ON "portal_notification"("beneficiary_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "portal_notification_beneficiary_read_idx" ON "portal_notification"("beneficiary_id", "read_at");

-- CreateIndex
CREATE UNIQUE INDEX "portal_support_ticket_number_key" ON "portal_support_ticket"("number");

-- CreateIndex
CREATE INDEX "portal_ticket_beneficiary_updated_idx" ON "portal_support_ticket"("beneficiary_id", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "portal_ticket_status_idx" ON "portal_support_ticket"("status");

-- CreateIndex
CREATE INDEX "portal_ticket_message_ticket_idx" ON "portal_support_ticket_message"("ticket_id", "created_at");

-- CreateIndex
CREATE INDEX "portal_library_visibility_idx" ON "portal_library_item"("visibility", "office_id");

-- CreateIndex
CREATE INDEX "portal_library_type_idx" ON "portal_library_item"("type");

-- CreateIndex
CREATE INDEX "portal_library_favorite_beneficiary_idx" ON "portal_library_favorite"("beneficiary_id");

-- CreateIndex
CREATE UNIQUE INDEX "portal_library_favorite_beneficiary_id_library_item_id_key" ON "portal_library_favorite"("beneficiary_id", "library_item_id");

-- CreateIndex
CREATE INDEX "portal_certificate_beneficiary_idx" ON "portal_certificate"("beneficiary_id", "issued_at" DESC);

-- CreateIndex
CREATE INDEX "portal_calendar_beneficiary_starts_idx" ON "portal_calendar_event"("beneficiary_id", "starts_at");

-- CreateIndex
CREATE INDEX "portal_faq_category_idx" ON "portal_faq"("category_ct");

-- CreateIndex
CREATE INDEX "portal_assistant_log_beneficiary_idx" ON "portal_assistant_log"("beneficiary_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "beneficiary_username_idx" ON "beneficiary"("username");

-- CreateIndex
CREATE INDEX "beneficiary_locked_until_idx" ON "beneficiary"("locked_until");

-- CreateIndex
CREATE INDEX "beneficiary_deletion_requested_idx" ON "beneficiary"("deletion_requested_at");

-- AddForeignKey
ALTER TABLE "portal_emergency_contact" ADD CONSTRAINT "portal_emergency_contact_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_invitation" ADD CONSTRAINT "portal_invitation_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_email_verification" ADD CONSTRAINT "portal_email_verification_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_password_reset" ADD CONSTRAINT "portal_password_reset_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_notification" ADD CONSTRAINT "portal_notification_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_support_ticket" ADD CONSTRAINT "portal_support_ticket_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_support_ticket_message" ADD CONSTRAINT "portal_support_ticket_message_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "portal_support_ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_library_favorite" ADD CONSTRAINT "portal_library_favorite_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_library_favorite" ADD CONSTRAINT "portal_library_favorite_library_item_id_fkey" FOREIGN KEY ("library_item_id") REFERENCES "portal_library_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_certificate" ADD CONSTRAINT "portal_certificate_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_calendar_event" ADD CONSTRAINT "portal_calendar_event_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_assistant_log" ADD CONSTRAINT "portal_assistant_log_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;
