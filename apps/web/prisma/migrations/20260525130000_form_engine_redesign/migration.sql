-- DropForeignKey
ALTER TABLE "form_definition_h" DROP CONSTRAINT "form_definition_h_created_by_fkey";

-- DropForeignKey
ALTER TABLE "form_definition_h" DROP CONSTRAINT "form_definition_h_form_definition_id_fkey";

-- DropForeignKey
ALTER TABLE "form_engine_catalog" DROP CONSTRAINT "form_engine_catalog_component_id_fkey";

-- DropForeignKey
ALTER TABLE "form_engine_catalog" DROP CONSTRAINT "form_engine_catalog_project_id_fkey";

-- DropForeignKey
ALTER TABLE "form_engine_component" DROP CONSTRAINT "form_engine_component_project_id_fkey";

-- DropForeignKey
ALTER TABLE "form_engine_form_undo_log" DROP CONSTRAINT "form_engine_form_undo_log_form_id_fkey";

-- DropForeignKey
ALTER TABLE "form_engine_form_version" DROP CONSTRAINT "form_engine_form_version_form_id_fkey";

-- DropForeignKey
ALTER TABLE "form_engine_service" DROP CONSTRAINT "form_engine_service_component_id_fkey";

-- DropForeignKey
ALTER TABLE "form_engine_service" DROP CONSTRAINT "form_engine_service_project_id_fkey";

-- DropForeignKey
ALTER TABLE "form_engine_service_form" DROP CONSTRAINT "form_engine_service_form_form_id_fkey";

-- DropForeignKey
ALTER TABLE "form_engine_service_form" DROP CONSTRAINT "form_engine_service_form_service_id_fkey";

-- DropForeignKey
ALTER TABLE "form_engine_workbench_form" DROP CONSTRAINT "form_engine_workbench_form_component_id_fkey";

-- DropForeignKey
ALTER TABLE "form_engine_workbench_form" DROP CONSTRAINT "form_engine_workbench_form_project_id_fkey";

-- DropForeignKey
ALTER TABLE "form_field_config" DROP CONSTRAINT "form_field_config_form_definition_id_fkey";

-- DropForeignKey
ALTER TABLE "form_field_override" DROP CONSTRAINT "form_field_override_form_definition_id_fkey";

-- DropForeignKey
ALTER TABLE "form_relation" DROP CONSTRAINT "form_relation_form_definition_id_fkey";

-- DropTable
DROP TABLE "form_definition_h";

-- DropTable
DROP TABLE "form_engine_catalog";

-- DropTable
DROP TABLE "form_engine_component";

-- DropTable
DROP TABLE "form_engine_form_undo_log";

-- DropTable
DROP TABLE "form_engine_form_version";

-- DropTable
DROP TABLE "form_engine_project";

-- DropTable
DROP TABLE "form_engine_service";

-- DropTable
DROP TABLE "form_engine_service_form";

-- DropTable
DROP TABLE "form_engine_workbench_form";

-- DropTable
DROP TABLE "form_field_config";

-- DropTable
DROP TABLE "form_field_override";

-- DropTable
DROP TABLE "form_relation";

-- CreateTable
CREATE TABLE "fe_project" (
    "id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "code" VARCHAR(50) NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "languages" JSONB NOT NULL DEFAULT '["en"]',
    "default_language" VARCHAR(10) NOT NULL DEFAULT 'en',
    "active_component_id" VARCHAR(50),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "fe_project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fe_component" (
    "id" VARCHAR(50) NOT NULL,
    "project_id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "icon" VARCHAR(100) NOT NULL DEFAULT '',
    "color" VARCHAR(20) NOT NULL DEFAULT '',
    "common_fields" JSONB NOT NULL DEFAULT '[]',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "fe_component_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fe_service" (
    "id" VARCHAR(50) NOT NULL,
    "project_id" VARCHAR(50) NOT NULL,
    "component_id" VARCHAR(50),
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "color" VARCHAR(20),
    "icon" VARCHAR(100),
    "tab_label" VARCHAR(100),
    "name_i18n" JSONB,
    "tab_label_i18n" JSONB,
    "description_i18n" JSONB,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "fe_service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fe_service_form" (
    "service_id" VARCHAR(50) NOT NULL,
    "form_id" VARCHAR(50) NOT NULL,

    CONSTRAINT "fe_service_form_pkey" PRIMARY KEY ("service_id","form_id")
);

-- CreateTable
CREATE TABLE "fe_workbench_form" (
    "id" VARCHAR(50) NOT NULL,
    "project_id" VARCHAR(50) NOT NULL,
    "component_id" VARCHAR(50),
    "form_id" VARCHAR(100) NOT NULL DEFAULT '',
    "title" VARCHAR(255) NOT NULL DEFAULT '',
    "title_i18n" JSONB,
    "uid" CHAR(8),
    "file_name" VARCHAR(255) NOT NULL DEFAULT '',
    "file_size" INTEGER NOT NULL DEFAULT 0,
    "file_type" VARCHAR(100) NOT NULL DEFAULT '',
    "file_key" VARCHAR(255),
    "status" VARCHAR(30) NOT NULL DEFAULT 'uploaded',
    "service_group" VARCHAR(100),
    "schema" JSONB NOT NULL DEFAULT '[]',
    "columns" JSONB NOT NULL DEFAULT '[]',
    "choice_lists" JSONB NOT NULL DEFAULT '{}',
    "choice_list_meta" JSONB NOT NULL DEFAULT '{}',
    "detected_type" VARCHAR(50),
    "detected_languages" JSONB,
    "confidence" DOUBLE PRECISION,
    "field_count" INTEGER NOT NULL DEFAULT 0,
    "analyze_error" TEXT,
    "role" VARCHAR(30) NOT NULL DEFAULT 'data-collection',
    "pdf_settings" JSONB,
    "current_version" INTEGER NOT NULL DEFAULT 0,
    "reviewer_approved" BOOLEAN NOT NULL DEFAULT false,
    "reviewer_approved_at" TIMESTAMP(0),
    "reviewer_approved_by" VARCHAR(50),
    "note" TEXT,
    "soft_delete" BOOLEAN DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "fe_workbench_form_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fe_form_version" (
    "id" VARCHAR(50) NOT NULL,
    "form_id" VARCHAR(50) NOT NULL,
    "version" INTEGER NOT NULL,
    "schema" JSONB NOT NULL DEFAULT '[]',
    "columns" JSONB NOT NULL DEFAULT '[]',
    "choice_lists" JSONB NOT NULL DEFAULT '{}',
    "label" VARCHAR(255),
    "notes" TEXT NOT NULL DEFAULT '',
    "change_summary" JSONB,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" VARCHAR(50),

    CONSTRAINT "fe_form_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fe_undo_log" (
    "id" VARCHAR(50) NOT NULL,
    "form_id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50),
    "user_name" VARCHAR(255),
    "op_type" VARCHAR(50) NOT NULL,
    "field_uid" CHAR(8),
    "before_state" JSONB,
    "after_state" JSONB,
    "description" TEXT NOT NULL DEFAULT '',
    "is_undone" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fe_undo_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fe_component_project_idx" ON "fe_component"("project_id");

-- CreateIndex
CREATE INDEX "fe_service_project_idx" ON "fe_service"("project_id");

-- CreateIndex
CREATE INDEX "fe_service_component_idx" ON "fe_service"("component_id");

-- CreateIndex
CREATE INDEX "fe_service_form_service_idx" ON "fe_service_form"("service_id");

-- CreateIndex
CREATE INDEX "fe_service_form_form_idx" ON "fe_service_form"("form_id");

-- CreateIndex
CREATE UNIQUE INDEX "fe_workbench_form_uid_key" ON "fe_workbench_form"("uid");

-- CreateIndex
CREATE INDEX "fe_workbench_form_project_idx" ON "fe_workbench_form"("project_id");

-- CreateIndex
CREATE INDEX "fe_workbench_form_component_idx" ON "fe_workbench_form"("component_id");

-- CreateIndex
CREATE INDEX "fe_workbench_form_status_idx" ON "fe_workbench_form"("status");

-- CreateIndex
CREATE INDEX "fe_form_version_form_idx" ON "fe_form_version"("form_id");

-- CreateIndex
CREATE UNIQUE INDEX "fe_form_version_form_id_version_key" ON "fe_form_version"("form_id", "version");

-- CreateIndex
CREATE INDEX "fe_undo_log_form_idx" ON "fe_undo_log"("form_id", "created_at");

-- CreateIndex
CREATE INDEX "form_response_values_gin_idx" ON "form_response" USING GIN ("values" jsonb_path_ops);

-- AddForeignKey
ALTER TABLE "fe_component" ADD CONSTRAINT "fe_component_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "fe_project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fe_service" ADD CONSTRAINT "fe_service_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "fe_project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fe_service" ADD CONSTRAINT "fe_service_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "fe_component"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fe_service_form" ADD CONSTRAINT "fe_service_form_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "fe_service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fe_service_form" ADD CONSTRAINT "fe_service_form_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "fe_workbench_form"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fe_workbench_form" ADD CONSTRAINT "fe_workbench_form_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "fe_project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fe_workbench_form" ADD CONSTRAINT "fe_workbench_form_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "fe_component"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fe_form_version" ADD CONSTRAINT "fe_form_version_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "fe_workbench_form"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fe_undo_log" ADD CONSTRAINT "fe_undo_log_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "fe_workbench_form"("id") ON DELETE CASCADE ON UPDATE CASCADE;

