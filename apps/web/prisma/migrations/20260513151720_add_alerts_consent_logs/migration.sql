-- CreateTable
CREATE TABLE "alert" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" VARCHAR(50) NOT NULL,
    "title" VARCHAR(100) NOT NULL,
    "content" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 1,
    "type" INTEGER NOT NULL DEFAULT 1,
    "scheduled_at" TIMESTAMP(0),
    "assigned_to" JSONB NOT NULL,
    "assigned_type" VARCHAR(50) NOT NULL,
    "sent" BOOLEAN NOT NULL DEFAULT false,
    "soft_delete" BOOLEAN DEFAULT false,

    CONSTRAINT "alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alert_user" (
    "id" VARCHAR(50) NOT NULL,
    "alert_id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMP(0),

    CONSTRAINT "alert_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subject_consent_agreement" (
    "id" VARCHAR(50) NOT NULL,
    "version_id" VARCHAR(50) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" VARCHAR(50) NOT NULL,

    CONSTRAINT "subject_consent_agreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subject_consent_translation" (
    "id" VARCHAR(50) NOT NULL,
    "agreement_id" VARCHAR(50) NOT NULL,
    "lang" VARCHAR(10) NOT NULL,
    "default_lang" BOOLEAN NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "content" TEXT NOT NULL,

    CONSTRAINT "subject_consent_translation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subject_consent_acceptance" (
    "id" VARCHAR(50) NOT NULL,
    "subject_id" VARCHAR(50) NOT NULL,
    "model" VARCHAR(50) NOT NULL,
    "agreement_id" VARCHAR(50) NOT NULL,
    "translation_id" VARCHAR(50) NOT NULL,
    "accepted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" VARCHAR(50),

    CONSTRAINT "subject_consent_acceptance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_log" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" VARCHAR(50),
    "ip_address" VARCHAR(45),
    "method" VARCHAR(10),
    "endpoint" VARCHAR(255),
    "status_code" INTEGER,
    "response_time" INTEGER,
    "action_type" VARCHAR(100) DEFAULT 'API_REQUEST',
    "error_message" TEXT,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "system_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unified_application_log" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" VARCHAR(50),
    "ip_address" VARCHAR(50),
    "module" VARCHAR(100) NOT NULL,
    "action_type" VARCHAR(100) NOT NULL,
    "metadata" JSONB,
    "level" VARCHAR(10) DEFAULT 'info',

    CONSTRAINT "unified_application_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "alert_type_idx" ON "alert"("type");

-- CreateIndex
CREATE INDEX "alert_user_id_idx" ON "alert"("user_id");

-- CreateIndex
CREATE INDEX "alert_sent_idx" ON "alert"("sent");

-- CreateIndex
CREATE INDEX "alert_created_at_idx" ON "alert"("created_at");

-- CreateIndex
CREATE INDEX "alert_user_alert_id_idx" ON "alert_user"("alert_id");

-- CreateIndex
CREATE INDEX "alert_user_user_id_idx" ON "alert_user"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "alert_user_alert_id_user_id_key" ON "alert_user"("alert_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "subject_consent_agreement_version_id_key" ON "subject_consent_agreement"("version_id");

-- CreateIndex
CREATE INDEX "subject_consent_agreement_is_active_idx" ON "subject_consent_agreement"("is_active");

-- CreateIndex
CREATE INDEX "subject_consent_translation_agreement_id_idx" ON "subject_consent_translation"("agreement_id");

-- CreateIndex
CREATE UNIQUE INDEX "subject_consent_translation_agreement_id_lang_key" ON "subject_consent_translation"("agreement_id", "lang");

-- CreateIndex
CREATE INDEX "subject_consent_acceptance_agreement_id_idx" ON "subject_consent_acceptance"("agreement_id");

-- CreateIndex
CREATE INDEX "subject_consent_acceptance_subject_id_model_idx" ON "subject_consent_acceptance"("subject_id", "model");

-- CreateIndex
CREATE INDEX "system_log_created_at_idx" ON "system_log"("created_at");

-- CreateIndex
CREATE INDEX "system_log_user_id_idx" ON "system_log"("user_id");

-- CreateIndex
CREATE INDEX "system_log_endpoint_idx" ON "system_log"("endpoint");

-- CreateIndex
CREATE INDEX "system_log_status_code_idx" ON "system_log"("status_code");

-- CreateIndex
CREATE INDEX "system_log_action_type_idx" ON "system_log"("action_type");

-- CreateIndex
CREATE INDEX "unified_application_log_created_at_idx" ON "unified_application_log"("created_at");

-- CreateIndex
CREATE INDEX "unified_application_log_user_id_idx" ON "unified_application_log"("user_id");

-- CreateIndex
CREATE INDEX "unified_application_log_module_action_type_idx" ON "unified_application_log"("module", "action_type");

-- CreateIndex
CREATE INDEX "unified_application_log_level_idx" ON "unified_application_log"("level");

-- AddForeignKey
ALTER TABLE "alert" ADD CONSTRAINT "alert_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_user" ADD CONSTRAINT "alert_user_alert_id_fkey" FOREIGN KEY ("alert_id") REFERENCES "alert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_user" ADD CONSTRAINT "alert_user_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_consent_agreement" ADD CONSTRAINT "subject_consent_agreement_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_consent_translation" ADD CONSTRAINT "subject_consent_translation_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "subject_consent_agreement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_consent_acceptance" ADD CONSTRAINT "subject_consent_acceptance_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "subject_consent_agreement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_consent_acceptance" ADD CONSTRAINT "subject_consent_acceptance_translation_id_fkey" FOREIGN KEY ("translation_id") REFERENCES "subject_consent_translation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
