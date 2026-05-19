-- CreateTable
CREATE TABLE "report_definition" (
    "id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "query_key" VARCHAR(100) NOT NULL,
    "canvas" JSONB NOT NULL DEFAULT '{}',
    "status" VARCHAR(20) NOT NULL DEFAULT 'draft',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "report_definition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_definition_h" (
    "id" VARCHAR(50) NOT NULL,
    "definition_id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "canvas" JSONB NOT NULL DEFAULT '{}',
    "version" INTEGER NOT NULL,
    "saved_by" VARCHAR(50) NOT NULL,
    "saved_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_definition_h_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_browser_preset" (
    "id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "module_id" VARCHAR(100) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "filters" JSONB NOT NULL DEFAULT '{}',
    "sort" JSONB,
    "hidden_columns" JSONB NOT NULL DEFAULT '[]',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_browser_preset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "report_definition_status_idx" ON "report_definition"("status");

-- CreateIndex
CREATE INDEX "report_definition_created_by_idx" ON "report_definition"("created_by");

-- CreateIndex
CREATE INDEX "report_definition_h_definition_id_idx" ON "report_definition_h"("definition_id");

-- CreateIndex
CREATE INDEX "report_definition_h_saved_at_idx" ON "report_definition_h"("saved_at");

-- CreateIndex
CREATE INDEX "user_browser_preset_user_id_module_id_idx" ON "user_browser_preset"("user_id", "module_id");

-- AddForeignKey
ALTER TABLE "report_definition_h" ADD CONSTRAINT "report_definition_h_definition_id_fkey" FOREIGN KEY ("definition_id") REFERENCES "report_definition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
