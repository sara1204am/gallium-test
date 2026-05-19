-- CreateTable
CREATE TABLE "catalog" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "code" VARCHAR(100) NOT NULL,
    "name" VARCHAR(255),
    "description" TEXT,
    "office_id" VARCHAR(50),
    "soft_delete" BOOLEAN DEFAULT false,

    CONSTRAINT "catalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog_dependency" (
    "id" VARCHAR(50) NOT NULL,
    "child_id" VARCHAR(50) NOT NULL,
    "parent_id" VARCHAR(50) NOT NULL,

    CONSTRAINT "catalog_dependency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog_item" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "catalog_id" VARCHAR(50) NOT NULL,
    "code" VARCHAR(100) NOT NULL,
    "label" VARCHAR(255),
    "parent_item_id" VARCHAR(50),
    "sort_order" INTEGER DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "soft_delete" BOOLEAN DEFAULT false,
    "object_field" JSONB,

    CONSTRAINT "catalog_item_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "catalog_code_key" ON "catalog"("code");

-- CreateIndex
CREATE INDEX "catalog_code_idx" ON "catalog"("code");

-- CreateIndex
CREATE INDEX "catalog_office_id_idx" ON "catalog"("office_id");

-- CreateIndex
CREATE INDEX "catalog_dependency_parent_id_idx" ON "catalog_dependency"("parent_id");

-- CreateIndex
CREATE UNIQUE INDEX "catalog_dependency_child_id_parent_id_key" ON "catalog_dependency"("child_id", "parent_id");

-- CreateIndex
CREATE INDEX "catalog_item_catalog_id_idx" ON "catalog_item"("catalog_id");

-- CreateIndex
CREATE INDEX "catalog_item_parent_item_id_idx" ON "catalog_item"("parent_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "catalog_item_catalog_id_code_key" ON "catalog_item"("catalog_id", "code");

-- AddForeignKey
ALTER TABLE "catalog_dependency" ADD CONSTRAINT "catalog_dependency_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "catalog"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog_dependency" ADD CONSTRAINT "catalog_dependency_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "catalog"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog_item" ADD CONSTRAINT "catalog_item_catalog_id_fkey" FOREIGN KEY ("catalog_id") REFERENCES "catalog"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog_item" ADD CONSTRAINT "catalog_item_parent_item_id_fkey" FOREIGN KEY ("parent_item_id") REFERENCES "catalog_item"("id") ON DELETE SET NULL ON UPDATE CASCADE;
