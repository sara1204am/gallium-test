-- CreateTable
CREATE TABLE "report_template_v2" (
    "id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "slug" VARCHAR(100) NOT NULL,
    "category" VARCHAR(50) NOT NULL,
    "tags" TEXT[],
    "version" VARCHAR(20) NOT NULL DEFAULT '1.0',
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "requires_signature" BOOLEAN NOT NULL DEFAULT false,
    "signature_reason" VARCHAR(200),
    "engine" VARCHAR(20) NOT NULL DEFAULT 'auto',
    "canvas_json" JSONB NOT NULL,
    "datasources" JSONB NOT NULL,
    "parameters" JSONB NOT NULL,
    "public_config" JSONB,
    "thumbnail" VARCHAR(500),
    "folder_id" VARCHAR(50),
    "owner_id" VARCHAR(50) NOT NULL,
    "soft_delete" BOOLEAN DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "report_template_v2_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_template_version" (
    "id" VARCHAR(50) NOT NULL,
    "template_id" VARCHAR(50) NOT NULL,
    "version" VARCHAR(20) NOT NULL,
    "canvas_json" JSONB NOT NULL,
    "changelog" TEXT,
    "created_by" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_template_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "generated_report" (
    "id" VARCHAR(50) NOT NULL,
    "template_id" VARCHAR(50) NOT NULL,
    "job_id" VARCHAR(100),
    "status" VARCHAR(20) NOT NULL,
    "params" JSONB NOT NULL,
    "output" VARCHAR(10) NOT NULL,
    "engine" VARCHAR(20) NOT NULL,
    "file_path" VARCHAR(500),
    "file_size" INTEGER,
    "page_count" INTEGER,
    "hash" VARCHAR(64),
    "signed_at" TIMESTAMP(3),
    "signer_user_id" VARCHAR(50),
    "error_message" TEXT,
    "requested_by" VARCHAR(50) NOT NULL,
    "is_local" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "generated_report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pki_certificate" (
    "id" VARCHAR(50) NOT NULL,
    "type" VARCHAR(20) NOT NULL,
    "common_name" VARCHAR(200) NOT NULL,
    "certificate" TEXT NOT NULL,
    "encrypted_private_key" TEXT NOT NULL,
    "serial_number" VARCHAR(100) NOT NULL,
    "valid_from" TIMESTAMP(3) NOT NULL,
    "valid_to" TIMESTAMP(3) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "pki_certificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_certificate" (
    "id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "certificate" TEXT NOT NULL,
    "p12_bundle" BYTEA NOT NULL,
    "serial_number" VARCHAR(100) NOT NULL,
    "valid_from" TIMESTAMP(3) NOT NULL,
    "valid_to" TIMESTAMP(3) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    "revoked_at" TIMESTAMP(3),
    "revocation_reason" VARCHAR(200),

    CONSTRAINT "user_certificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revoked_certificate" (
    "id" VARCHAR(50) NOT NULL,
    "serial_number" VARCHAR(100) NOT NULL,
    "revoked_at" TIMESTAMP(3) NOT NULL,
    "reason" VARCHAR(200) NOT NULL,

    CONSTRAINT "revoked_certificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signature_audit_log" (
    "id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "generated_report_id" VARCHAR(50) NOT NULL,
    "document_hash" VARCHAR(64) NOT NULL,
    "certificate_serial" VARCHAR(100) NOT NULL,
    "signed_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" VARCHAR(200) NOT NULL,

    CONSTRAINT "signature_audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_subscription" (
    "id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "template_id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "cron_expr" VARCHAR(100) NOT NULL,
    "timezone" VARCHAR(50) NOT NULL DEFAULT 'America/La_Paz',
    "params" JSONB NOT NULL,
    "delivery" JSONB NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    "run_as_service" BOOLEAN NOT NULL DEFAULT false,
    "starts_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),
    "last_run_at" TIMESTAMP(3),
    "next_run_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_execution" (
    "id" VARCHAR(50) NOT NULL,
    "subscription_id" VARCHAR(50) NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "generated_id" VARCHAR(50),
    "error_message" TEXT,
    "executed_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_execution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "broadcasting" (
    "id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "template_id" VARCHAR(50) NOT NULL,
    "requested_by" VARCHAR(50) NOT NULL,
    "shared_params" JSONB NOT NULL,
    "delivery" JSONB NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "total_count" INTEGER NOT NULL,
    "sent_count" INTEGER NOT NULL DEFAULT 0,
    "failed_count" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "broadcasting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "broadcast_recipient" (
    "id" VARCHAR(50) NOT NULL,
    "broadcasting_id" VARCHAR(50) NOT NULL,
    "external_id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "email" VARCHAR(200),
    "extra_params" JSONB,
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "generated_id" VARCHAR(50),
    "error_message" TEXT,
    "processed_at" TIMESTAMP(3),

    CONSTRAINT "broadcast_recipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_api_key" (
    "id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "key_hash" VARCHAR(100) NOT NULL,
    "prefix" VARCHAR(10) NOT NULL,
    "allowed_slugs" TEXT[],
    "rate_limit" INTEGER NOT NULL DEFAULT 60,
    "owner_id" VARCHAR(50) NOT NULL,
    "last_used_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_api_key_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "report_template_v2_slug_key" ON "report_template_v2"("slug");
CREATE INDEX "report_template_v2_owner_id_idx" ON "report_template_v2"("owner_id");
CREATE INDEX "report_template_v2_slug_idx" ON "report_template_v2"("slug");
CREATE INDEX "report_template_v2_is_published_idx" ON "report_template_v2"("is_published");

CREATE INDEX "report_template_version_template_id_idx" ON "report_template_version"("template_id");

CREATE UNIQUE INDEX "generated_report_job_id_key" ON "generated_report"("job_id");
CREATE UNIQUE INDEX "generated_report_hash_key" ON "generated_report"("hash");
CREATE INDEX "generated_report_template_id_idx" ON "generated_report"("template_id");
CREATE INDEX "generated_report_requested_by_idx" ON "generated_report"("requested_by");
CREATE INDEX "generated_report_status_idx" ON "generated_report"("status");

CREATE UNIQUE INDEX "pki_certificate_serial_number_key" ON "pki_certificate"("serial_number");
CREATE INDEX "pki_certificate_status_idx" ON "pki_certificate"("status");

CREATE UNIQUE INDEX "user_certificate_serial_number_key" ON "user_certificate"("serial_number");
CREATE INDEX "user_certificate_user_id_idx" ON "user_certificate"("user_id");
CREATE INDEX "user_certificate_status_idx" ON "user_certificate"("status");

CREATE UNIQUE INDEX "revoked_certificate_serial_number_key" ON "revoked_certificate"("serial_number");

CREATE INDEX "signature_audit_log_user_id_idx" ON "signature_audit_log"("user_id");
CREATE INDEX "signature_audit_log_generated_report_id_idx" ON "signature_audit_log"("generated_report_id");

CREATE INDEX "report_subscription_user_id_idx" ON "report_subscription"("user_id");
CREATE INDEX "report_subscription_status_idx" ON "report_subscription"("status");

CREATE INDEX "subscription_execution_subscription_id_idx" ON "subscription_execution"("subscription_id");

CREATE INDEX "broadcasting_requested_by_idx" ON "broadcasting"("requested_by");
CREATE INDEX "broadcasting_status_idx" ON "broadcasting"("status");

CREATE INDEX "broadcast_recipient_broadcasting_id_idx" ON "broadcast_recipient"("broadcasting_id");
CREATE INDEX "broadcast_recipient_status_idx" ON "broadcast_recipient"("status");

CREATE UNIQUE INDEX "report_api_key_key_hash_key" ON "report_api_key"("key_hash");
CREATE INDEX "report_api_key_owner_id_idx" ON "report_api_key"("owner_id");

-- AddForeignKey
ALTER TABLE "report_template_version" ADD CONSTRAINT "report_template_version_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "report_template_v2"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_report" ADD CONSTRAINT "generated_report_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "report_template_v2"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_execution" ADD CONSTRAINT "subscription_execution_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "report_subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "broadcast_recipient" ADD CONSTRAINT "broadcast_recipient_broadcasting_id_fkey" FOREIGN KEY ("broadcasting_id") REFERENCES "broadcasting"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
