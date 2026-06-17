-- CreateTable
CREATE TABLE "report_settings" (
    "id" VARCHAR(50) NOT NULL,
    "pki_org_name" VARCHAR(200) NOT NULL DEFAULT 'Gallium-10',
    "pki_country" VARCHAR(2) NOT NULL DEFAULT 'BO',
    "signer_name_mode" VARCHAR(10) NOT NULL DEFAULT 'locked',
    "default_sign_reason" VARCHAR(200),
    "cache_ttl_seconds" INTEGER NOT NULL DEFAULT 300,
    "job_timeout_ms" INTEGER NOT NULL DEFAULT 120000,
    "max_job_retries" INTEGER NOT NULL DEFAULT 3,
    "retention_days" INTEGER NOT NULL DEFAULT 0,
    "updated_by" VARCHAR(50),
    "updated_at" TIMESTAMP(0) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_settings_pkey" PRIMARY KEY ("id")
);
