-- CreateTable
CREATE TABLE "form_pivot_meta" (
    "id" VARCHAR(50) NOT NULL,
    "form_definition_id" VARCHAR(50) NOT NULL,
    "view_name" VARCHAR(120) NOT NULL,
    "field_keys" JSONB NOT NULL,
    "field_types" JSONB NOT NULL DEFAULT '{}',
    "last_refreshed_at" TIMESTAMP(0),
    "refresh_status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "refresh_error" TEXT,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,

    CONSTRAINT "form_pivot_meta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_export_job" (
    "id" VARCHAR(50) NOT NULL,
    "form_definition_id" VARCHAR(50) NOT NULL,
    "requested_by" VARCHAR(50) NOT NULL,
    "format" VARCHAR(10) NOT NULL,
    "filters" JSONB NOT NULL DEFAULT '{}',
    "status" VARCHAR(20) NOT NULL DEFAULT 'queued',
    "row_count" INTEGER,
    "storage_key" VARCHAR(500),
    "error_message" TEXT,
    "requested_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(0),

    CONSTRAINT "form_export_job_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_response_amendment" (
    "id" VARCHAR(50) NOT NULL,
    "response_id" VARCHAR(50) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "previous_values" JSONB NOT NULL,
    "new_values" JSONB NOT NULL,
    "changed_fields" JSONB NOT NULL DEFAULT '[]',
    "amended_by" VARCHAR(50) NOT NULL,
    "amended_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT,
    "ip_address" VARCHAR(45),

    CONSTRAINT "form_response_amendment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_profile_config" (
    "id" VARCHAR(50) NOT NULL,
    "form_definition_id" VARCHAR(50) NOT NULL,
    "scope_type" VARCHAR(20) NOT NULL,
    "scope_id" VARCHAR(50) NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "field_overrides" JSONB NOT NULL DEFAULT '{}',
    "section_overrides" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,

    CONSTRAINT "form_profile_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_pivot_data_source" (
    "id" VARCHAR(50) NOT NULL,
    "form_definition_id" VARCHAR(50) NOT NULL,
    "query_key" VARCHAR(120) NOT NULL,
    "label" VARCHAR(200) NOT NULL,
    "view_name" VARCHAR(120) NOT NULL,
    "columns" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,

    CONSTRAINT "form_pivot_data_source_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "form_pivot_meta_refresh_status_idx" ON "form_pivot_meta"("refresh_status");

-- CreateIndex
CREATE INDEX "form_pivot_meta_refresh_status_last_refreshed_at_idx" ON "form_pivot_meta"("refresh_status", "last_refreshed_at");

-- CreateIndex
CREATE UNIQUE INDEX "form_pivot_meta_form_definition_id_key" ON "form_pivot_meta"("form_definition_id");

-- CreateIndex
CREATE INDEX "form_export_job_requested_by_idx" ON "form_export_job"("requested_by");

-- CreateIndex
CREATE INDEX "form_export_job_status_idx" ON "form_export_job"("status");

-- CreateIndex
CREATE INDEX "form_export_job_requested_at_idx" ON "form_export_job"("requested_at" DESC);

-- CreateIndex
CREATE INDEX "form_export_job_form_definition_id_status_idx" ON "form_export_job"("form_definition_id", "status");

-- CreateIndex
CREATE INDEX "form_response_amendment_response_id_version_idx" ON "form_response_amendment"("response_id", "version");

-- CreateIndex
CREATE INDEX "form_response_amendment_response_id_idx" ON "form_response_amendment"("response_id");

-- CreateIndex
CREATE INDEX "form_response_amendment_amended_by_idx" ON "form_response_amendment"("amended_by");

-- CreateIndex
CREATE INDEX "form_response_amendment_amended_at_idx" ON "form_response_amendment"("amended_at" DESC);

-- CreateIndex
CREATE INDEX "form_profile_config_form_definition_id_scope_type_idx" ON "form_profile_config"("form_definition_id", "scope_type");

-- CreateIndex
CREATE INDEX "form_profile_config_form_definition_id_idx" ON "form_profile_config"("form_definition_id");

-- CreateIndex
CREATE UNIQUE INDEX "form_profile_config_form_definition_id_scope_type_scope_id_key" ON "form_profile_config"("form_definition_id", "scope_type", "scope_id");

-- CreateIndex
CREATE INDEX "form_pivot_data_source_query_key_idx" ON "form_pivot_data_source"("query_key");

-- CreateIndex
CREATE UNIQUE INDEX "form_pivot_data_source_form_definition_id_key" ON "form_pivot_data_source"("form_definition_id");

-- CreateIndex
CREATE UNIQUE INDEX "form_pivot_data_source_query_key_key" ON "form_pivot_data_source"("query_key");

-- AddForeignKey
ALTER TABLE "form_pivot_meta" ADD CONSTRAINT "form_pivot_meta_form_definition_id_fkey" FOREIGN KEY ("form_definition_id") REFERENCES "form_definition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_export_job" ADD CONSTRAINT "form_export_job_form_definition_id_fkey" FOREIGN KEY ("form_definition_id") REFERENCES "form_definition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_response_amendment" ADD CONSTRAINT "form_response_amendment_response_id_fkey" FOREIGN KEY ("response_id") REFERENCES "form_response"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_profile_config" ADD CONSTRAINT "form_profile_config_form_definition_id_fkey" FOREIGN KEY ("form_definition_id") REFERENCES "form_definition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_pivot_data_source" ADD CONSTRAINT "form_pivot_data_source_form_definition_id_fkey" FOREIGN KEY ("form_definition_id") REFERENCES "form_definition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
