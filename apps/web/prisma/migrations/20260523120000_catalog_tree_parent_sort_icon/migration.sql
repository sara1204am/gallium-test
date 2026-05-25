-- AlterTable
ALTER TABLE "catalog" ADD COLUMN     "icon" VARCHAR(50),
ADD COLUMN     "parent_catalog_id" VARCHAR(50),
ADD COLUMN     "sort_order" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "catalog_parent_idx" ON "catalog"("parent_catalog_id");

-- AddForeignKey
ALTER TABLE "catalog" ADD CONSTRAINT "catalog_parent_catalog_id_fkey" FOREIGN KEY ("parent_catalog_id") REFERENCES "catalog"("id") ON DELETE SET NULL ON UPDATE CASCADE;
