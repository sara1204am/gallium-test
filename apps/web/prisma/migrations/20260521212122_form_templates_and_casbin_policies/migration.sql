-- CreateTable
CREATE TABLE "form_template_category" (
    "id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "slug" VARCHAR(150) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "form_template_category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_template" (
    "id" VARCHAR(50) NOT NULL,
    "category_id" VARCHAR(50),
    "name" VARCHAR(200) NOT NULL,
    "slug" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "fields" JSONB NOT NULL DEFAULT '[]',
    "catalogs" JSONB NOT NULL DEFAULT '{}',
    "columns" JSONB NOT NULL DEFAULT '[]',
    "created_by" VARCHAR(50),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "form_template_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "form_template_category_slug_key" ON "form_template_category"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "form_template_slug_key" ON "form_template"("slug");

-- CreateIndex
CREATE INDEX "form_template_category_idx" ON "form_template"("category_id");

-- AddForeignKey
ALTER TABLE "form_template" ADD CONSTRAINT "form_template_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "form_template_category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
