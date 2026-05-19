-- CreateTable
CREATE TABLE "user" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "first_name" VARCHAR(100),
    "last_name" VARCHAR(100),
    "address" TEXT,
    "phone" VARCHAR(150),
    "birth_date" DATE,
    "username" VARCHAR(100),
    "password" VARCHAR(255),
    "email" VARCHAR(100),
    "email_verified" BOOLEAN DEFAULT false,
    "verification_token" VARCHAR(100),
    "verification_token_expires_at" TIMESTAMP(3),
    "profile_image" VARCHAR(100),
    "status" VARCHAR(100),
    "soft_delete" BOOLEAN DEFAULT false,
    "object_field" JSONB,
    "passkey_recovery_codes_hash" TEXT[],
    "passkey_recovery_generated_at" TIMESTAMP(3),

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "office" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "name" VARCHAR(100),
    "type_id" VARCHAR(50),
    "code" VARCHAR(50) NOT NULL,
    "icon" VARCHAR(50),
    "country_ct" VARCHAR(50),
    "address" TEXT,
    "region_ct" VARCHAR(50),
    "city_ct" VARCHAR(50),
    "gps_coordinates" VARCHAR(50),
    "hours" VARCHAR(50),
    "phone" VARCHAR(100),
    "notes" TEXT,
    "office_dependency_id" VARCHAR(100),
    "soft_delete" BOOLEAN DEFAULT false,
    "status" BOOLEAN DEFAULT true,
    "object_field" JSONB,

    CONSTRAINT "office_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_office" (
    "id" VARCHAR(50) NOT NULL,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "user_id" VARCHAR(50),
    "office_id" VARCHAR(50),
    "soft_delete" BOOLEAN DEFAULT false,
    "status" BOOLEAN DEFAULT false,

    CONSTRAINT "user_office_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role" (
    "id" VARCHAR(50) NOT NULL,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "name" VARCHAR(100) NOT NULL,
    "soft_delete" BOOLEAN DEFAULT false,
    "status" BOOLEAN DEFAULT false,
    "office_type" JSONB,

    CONSTRAINT "role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_mapping" (
    "id" VARCHAR(50) NOT NULL,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "role_id" VARCHAR(50),
    "user_id" VARCHAR(50),
    "soft_delete" BOOLEAN DEFAULT false,
    "status" BOOLEAN DEFAULT false,

    CONSTRAINT "role_mapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_login_log" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" VARCHAR(50) NOT NULL,
    "ip" VARCHAR(50) NOT NULL,
    "host_info" TEXT,
    "auth_type" VARCHAR(50),
    "platform" TEXT,
    "location" VARCHAR(150),
    "jwt_token" TEXT,
    "session_end" TIMESTAMP(0),
    "session_duration" INTEGER,
    "terminated_by" TEXT,
    "warning_read" BOOLEAN DEFAULT false,
    "status" VARCHAR(50) DEFAULT 'ACTIVE',
    "action_type" VARCHAR(100) DEFAULT 'LOGIN',
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "user_login_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_configuration" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" VARCHAR(50) NOT NULL,
    "type" VARCHAR(200),
    "object" VARCHAR(200),
    "sub_id" VARCHAR(100),
    "param_a" VARCHAR(100),
    "param_b" VARCHAR(200),
    "param_c" VARCHAR(100),
    "array_field" JSONB,
    "object_field" JSONB,
    "text_field" TEXT,

    CONSTRAINT "user_configuration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_access_log" (
    "id" VARCHAR(50) NOT NULL,
    "admin_user_id" VARCHAR(50) NOT NULL,
    "log_type" VARCHAR(100) NOT NULL,
    "search_criteria" JSONB NOT NULL,
    "result_count" INTEGER NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_address" VARCHAR(50) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "audit_access_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "passkey_credential" (
    "id" VARCHAR(300) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "public_key" TEXT NOT NULL,
    "counter" INTEGER NOT NULL DEFAULT 0,
    "transports" VARCHAR(200),
    "aaguid" VARCHAR(50),
    "credential_device_type" VARCHAR(50),
    "credential_backed_up" BOOLEAN DEFAULT false,
    "nickname" VARCHAR(100),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(0),

    CONSTRAINT "passkey_credential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "passkey_challenge" (
    "id" TEXT NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "challenge" VARCHAR(255) NOT NULL,
    "type" VARCHAR(30) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "passkey_challenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "passkey_recovery_request" (
    "id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "token_hash" VARCHAR(255) NOT NULL,
    "consumed_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "ip_address" VARCHAR(45),
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "passkey_recovery_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "casbin_rule" (
    "id" SERIAL NOT NULL,
    "ptype" TEXT NOT NULL,
    "v0" TEXT,
    "v1" TEXT,
    "v2" TEXT,
    "v3" TEXT,
    "v4" TEXT,
    "v5" TEXT,

    CONSTRAINT "casbin_rule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "translation" (
    "id" VARCHAR(50) NOT NULL,
    "module" VARCHAR(100) NOT NULL,
    "key" VARCHAR(255) NOT NULL,
    "lang" VARCHAR(5) NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "translation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "username_email" ON "user"("username", "email");

-- CreateIndex
CREATE UNIQUE INDEX "email" ON "user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "username" ON "user"("username");

-- CreateIndex
CREATE INDEX "office_type_id" ON "office"("type_id");

-- CreateIndex
CREATE UNIQUE INDEX "office_code_key" ON "office"("code");

-- CreateIndex
CREATE INDEX "office_id" ON "user_office"("office_id");

-- CreateIndex
CREATE INDEX "user_id_map" ON "user_office"("user_id");

-- CreateIndex
CREATE INDEX "name" ON "role"("name");

-- CreateIndex
CREATE INDEX "user_id" ON "role_mapping"("user_id");

-- CreateIndex
CREATE INDEX "role_id" ON "role_mapping"("role_id");

-- CreateIndex
CREATE UNIQUE INDEX "role_id_user_id" ON "role_mapping"("role_id", "user_id");

-- CreateIndex
CREATE INDEX "user_login_log_created_at_idx" ON "user_login_log"("created_at");

-- CreateIndex
CREATE INDEX "user_login_log_user_id_idx" ON "user_login_log"("user_id");

-- CreateIndex
CREATE INDEX "user_login_log_action_type_idx" ON "user_login_log"("action_type");

-- CreateIndex
CREATE INDEX "audit_access_log_created_at_idx" ON "audit_access_log"("created_at");

-- CreateIndex
CREATE INDEX "audit_access_log_admin_user_id_idx" ON "audit_access_log"("admin_user_id");

-- CreateIndex
CREATE INDEX "audit_access_log_log_type_idx" ON "audit_access_log"("log_type");

-- CreateIndex
CREATE INDEX "passkey_user_id" ON "passkey_credential"("user_id");

-- CreateIndex
CREATE INDEX "passkey_challenge_user_type" ON "passkey_challenge"("user_id", "type");

-- CreateIndex
CREATE INDEX "passkey_challenge_created_at" ON "passkey_challenge"("created_at");

-- CreateIndex
CREATE INDEX "passkey_recovery_request_user_id_created_at_idx" ON "passkey_recovery_request"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "translation_lang_module_idx" ON "translation"("lang", "module");

-- CreateIndex
CREATE UNIQUE INDEX "translation_module_key_lang_key" ON "translation"("module", "key", "lang");

-- AddForeignKey
ALTER TABLE "office" ADD CONSTRAINT "office_office_dependency_id_fkey" FOREIGN KEY ("office_dependency_id") REFERENCES "office"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_office" ADD CONSTRAINT "user_office_ibfk_1" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "user_office" ADD CONSTRAINT "user_office_ibfk_2" FOREIGN KEY ("office_id") REFERENCES "office"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "role_mapping" ADD CONSTRAINT "role_mapping_ibfk_1" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "role_mapping" ADD CONSTRAINT "role_mapping_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_access_log" ADD CONSTRAINT "audit_access_log_admin_user_id_fkey" FOREIGN KEY ("admin_user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passkey_credential" ADD CONSTRAINT "passkey_credential_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "passkey_challenge" ADD CONSTRAINT "passkey_challenge_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "passkey_recovery_request" ADD CONSTRAINT "passkey_recovery_request_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE RESTRICT;
