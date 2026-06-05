-- AlterTable
ALTER TABLE "user_browser_preset" ADD COLUMN     "auto_refresh" VARCHAR(10),
ADD COLUMN     "density" VARCHAR(20),
ADD COLUMN     "page_size" INTEGER,
ADD COLUMN     "scroll_mode" VARCHAR(20),
ADD COLUMN     "view_mode" VARCHAR(20);

-- CreateTable
CREATE TABLE "office_ai_settings" (
    "id" VARCHAR(50) NOT NULL,
    "office_id" VARCHAR(50),
    "cap_key" VARCHAR(64) NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "updated_by" VARCHAR(50) NOT NULL,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "office_ai_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_browser_view" (
    "id" VARCHAR(50) NOT NULL,
    "module_id" VARCHAR(100) NOT NULL,
    "role" VARCHAR(50),
    "priority" INTEGER NOT NULL DEFAULT 0,
    "name" VARCHAR(100) NOT NULL,
    "filters" JSONB NOT NULL DEFAULT '{}',
    "sort" JSONB,
    "hidden_columns" JSONB NOT NULL DEFAULT '[]',
    "is_locked" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_browser_view_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pinned_row" (
    "id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "module_id" VARCHAR(100) NOT NULL,
    "row_id" VARCHAR(50) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pinned_row_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "office_ai_settings_cap_key_idx" ON "office_ai_settings"("cap_key");

-- CreateIndex
CREATE UNIQUE INDEX "office_ai_settings_office_id_cap_key_key" ON "office_ai_settings"("office_id", "cap_key");

-- CreateIndex
CREATE INDEX "system_browser_view_module_id_role_priority_idx" ON "system_browser_view"("module_id", "role", "priority");

-- CreateIndex
CREATE INDEX "pinned_row_user_id_module_id_position_idx" ON "pinned_row"("user_id", "module_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "pinned_row_user_id_module_id_row_id_key" ON "pinned_row"("user_id", "module_id", "row_id");

-- AddForeignKey
ALTER TABLE "office_ai_settings" ADD CONSTRAINT "office_ai_settings_cap_key_fkey" FOREIGN KEY ("cap_key") REFERENCES "ai_capability"("key") ON DELETE CASCADE ON UPDATE CASCADE;
