-- CreateTable
CREATE TABLE "app_theme" (
    "id" VARCHAR(50) NOT NULL,
    "office_id" VARCHAR(50),
    "primary" VARCHAR(20) NOT NULL DEFAULT '#2563eb',
    "primary_fg" VARCHAR(20) NOT NULL DEFAULT '#ffffff',
    "bg" VARCHAR(20) NOT NULL DEFAULT '#ffffff',
    "fg" VARCHAR(20) NOT NULL DEFAULT '#0f172a',
    "border" VARCHAR(20) NOT NULL DEFAULT '#e2e8f0',
    "muted" VARCHAR(20) NOT NULL DEFAULT '#64748b',
    "danger" VARCHAR(20) NOT NULL DEFAULT '#ef4444',
    "radius" VARCHAR(20) NOT NULL DEFAULT '6px',
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" VARCHAR(50) NOT NULL,

    CONSTRAINT "app_theme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_theme_preference" (
    "user_id" VARCHAR(50) NOT NULL,
    "mode" VARCHAR(10) NOT NULL DEFAULT 'system',
    "office_id" VARCHAR(50),

    CONSTRAINT "user_theme_preference_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "app_theme_office_id_key" ON "app_theme"("office_id");

-- CreateIndex
CREATE INDEX "app_theme_office_id_idx" ON "app_theme"("office_id");

-- AddForeignKey
ALTER TABLE "user_theme_preference" ADD CONSTRAINT "user_theme_preference_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
