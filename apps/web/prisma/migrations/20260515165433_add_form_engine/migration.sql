-- AlterTable
ALTER TABLE "catalog" ADD COLUMN     "description_translations" JSONB,
ADD COLUMN     "name_translations" JSONB;

-- AlterTable
ALTER TABLE "catalog_item" ADD COLUMN     "label_translations" JSONB;

-- CreateTable
CREATE TABLE "form_engine_project" (
    "id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "code" VARCHAR(50) NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "languages" JSONB NOT NULL DEFAULT '["en"]',
    "default_language" VARCHAR(10) NOT NULL DEFAULT 'en',
    "active_component_id" VARCHAR(50),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "form_engine_project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_engine_component" (
    "id" VARCHAR(50) NOT NULL,
    "project_id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "icon" VARCHAR(100) NOT NULL DEFAULT '',
    "color" VARCHAR(20) NOT NULL DEFAULT '',
    "common_fields" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "form_engine_component_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_engine_service" (
    "id" VARCHAR(50) NOT NULL,
    "project_id" VARCHAR(50) NOT NULL,
    "component_id" VARCHAR(50),
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "shared_fields" JSONB NOT NULL DEFAULT '[]',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "color" VARCHAR(20),
    "icon" VARCHAR(100),
    "tab_label" VARCHAR(100),
    "name_i18n" JSONB,
    "tab_label_i18n" JSONB,
    "description_i18n" JSONB,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "form_engine_service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_engine_service_form" (
    "service_id" VARCHAR(50) NOT NULL,
    "form_id" VARCHAR(50) NOT NULL,

    CONSTRAINT "form_engine_service_form_pkey" PRIMARY KEY ("service_id","form_id")
);

-- CreateTable
CREATE TABLE "form_engine_workbench_form" (
    "id" VARCHAR(50) NOT NULL,
    "project_id" VARCHAR(50) NOT NULL,
    "component_id" VARCHAR(50),
    "service_id" VARCHAR(50),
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
    "fields" JSONB NOT NULL DEFAULT '[]',
    "choice_lists" JSONB NOT NULL DEFAULT '{}',
    "choice_list_meta" JSONB NOT NULL DEFAULT '{}',
    "detected_type" VARCHAR(50),
    "detected_languages" JSONB,
    "confidence" DOUBLE PRECISION,
    "analyze_error" TEXT,
    "schema" JSONB,
    "role" VARCHAR(30) NOT NULL DEFAULT 'data-collection',
    "current_version" INTEGER NOT NULL DEFAULT 0,
    "reviewer_approved" BOOLEAN NOT NULL DEFAULT false,
    "reviewer_approved_at" TIMESTAMP(0),
    "reviewer_approved_by" VARCHAR(50),
    "note" TEXT,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "form_engine_workbench_form_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_engine_form_version" (
    "id" SERIAL NOT NULL,
    "form_id" VARCHAR(50) NOT NULL,
    "version" INTEGER NOT NULL,
    "fields" JSONB NOT NULL DEFAULT '[]',
    "choice_lists" JSONB NOT NULL DEFAULT '{}',
    "change_summary" JSONB,
    "notes" TEXT NOT NULL DEFAULT '',
    "saved_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "form_engine_form_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_engine_form_undo_log" (
    "id" SERIAL NOT NULL,
    "form_id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50),
    "user_name" VARCHAR(255),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "op_type" VARCHAR(50) NOT NULL,
    "field_uid" CHAR(8),
    "before_state" JSONB,
    "after_state" JSONB,
    "description" TEXT NOT NULL DEFAULT '',
    "is_undone" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "form_engine_form_undo_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_engine_catalog" (
    "id" VARCHAR(50) NOT NULL,
    "project_id" VARCHAR(50) NOT NULL,
    "component_id" VARCHAR(50),
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "uid" CHAR(8),
    "options" JSONB NOT NULL DEFAULT '[]',
    "aliases" JSONB NOT NULL DEFAULT '[]',
    "editable" BOOLEAN NOT NULL DEFAULT true,
    "title" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "form_engine_catalog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "form_engine_component_project_idx" ON "form_engine_component"("project_id");

-- CreateIndex
CREATE INDEX "form_engine_service_project_idx" ON "form_engine_service"("project_id");

-- CreateIndex
CREATE INDEX "form_engine_service_component_idx" ON "form_engine_service"("component_id");

-- CreateIndex
CREATE INDEX "form_engine_service_form_service_idx" ON "form_engine_service_form"("service_id");

-- CreateIndex
CREATE INDEX "form_engine_service_form_form_idx" ON "form_engine_service_form"("form_id");

-- CreateIndex
CREATE UNIQUE INDEX "form_engine_workbench_form_uid_key" ON "form_engine_workbench_form"("uid");

-- CreateIndex
CREATE INDEX "form_engine_workbench_form_project_idx" ON "form_engine_workbench_form"("project_id");

-- CreateIndex
CREATE INDEX "form_engine_workbench_form_component_idx" ON "form_engine_workbench_form"("component_id");

-- CreateIndex
CREATE INDEX "form_engine_workbench_form_status_idx" ON "form_engine_workbench_form"("status");

-- CreateIndex
CREATE INDEX "form_engine_form_version_form_idx" ON "form_engine_form_version"("form_id");

-- CreateIndex
CREATE UNIQUE INDEX "form_engine_form_version_form_id_version_key" ON "form_engine_form_version"("form_id", "version");

-- CreateIndex
CREATE INDEX "form_engine_form_undo_log_form_idx" ON "form_engine_form_undo_log"("form_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "form_engine_catalog_uid_key" ON "form_engine_catalog"("uid");

-- CreateIndex
CREATE INDEX "form_engine_catalog_project_idx" ON "form_engine_catalog"("project_id");

-- CreateIndex
CREATE INDEX "form_engine_catalog_component_idx" ON "form_engine_catalog"("component_id");

-- AddForeignKey
ALTER TABLE "form_engine_component" ADD CONSTRAINT "form_engine_component_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "form_engine_project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_engine_service" ADD CONSTRAINT "form_engine_service_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "form_engine_project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_engine_service" ADD CONSTRAINT "form_engine_service_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "form_engine_component"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_engine_service_form" ADD CONSTRAINT "form_engine_service_form_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "form_engine_service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_engine_service_form" ADD CONSTRAINT "form_engine_service_form_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "form_engine_workbench_form"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_engine_workbench_form" ADD CONSTRAINT "form_engine_workbench_form_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "form_engine_project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_engine_workbench_form" ADD CONSTRAINT "form_engine_workbench_form_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "form_engine_component"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_engine_form_version" ADD CONSTRAINT "form_engine_form_version_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "form_engine_workbench_form"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_engine_form_undo_log" ADD CONSTRAINT "form_engine_form_undo_log_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "form_engine_workbench_form"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_engine_catalog" ADD CONSTRAINT "form_engine_catalog_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "form_engine_project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_engine_catalog" ADD CONSTRAINT "form_engine_catalog_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "form_engine_component"("id") ON DELETE CASCADE ON UPDATE CASCADE;
