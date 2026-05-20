-- CreateTable
CREATE TABLE "custom_query_definition" (
    "id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "models" JSONB NOT NULL,
    "relations" JSONB NOT NULL,
    "columns" JSONB NOT NULL,
    "filters" JSONB NOT NULL,
    "created_by" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "soft_delete" BOOLEAN DEFAULT false,

    CONSTRAINT "custom_query_definition_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "custom_query_definition_created_by_idx" ON "custom_query_definition"("created_by");

-- CreateIndex
CREATE INDEX "custom_query_definition_soft_delete_idx" ON "custom_query_definition"("soft_delete");

-- AddForeignKey
ALTER TABLE "custom_query_definition" ADD CONSTRAINT "custom_query_definition_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
