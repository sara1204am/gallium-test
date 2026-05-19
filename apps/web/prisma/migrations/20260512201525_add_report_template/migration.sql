-- CreateTable
CREATE TABLE "report_template" (
    "id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "query_key" VARCHAR(100) NOT NULL,
    "parameters" JSONB NOT NULL DEFAULT '[]',
    "template" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "report_template_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "report_template_active_idx" ON "report_template"("active");
