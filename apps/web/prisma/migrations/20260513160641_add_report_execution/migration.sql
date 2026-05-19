-- CreateTable
CREATE TABLE "report_execution" (
    "id" VARCHAR(50) NOT NULL,
    "template_id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "params" JSONB NOT NULL DEFAULT '{}',
    "format" VARCHAR(10) NOT NULL DEFAULT 'html',
    "row_count" INTEGER,
    "duration_ms" INTEGER,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_execution_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "report_execution_template_id_idx" ON "report_execution"("template_id");

-- CreateIndex
CREATE INDEX "report_execution_user_id_idx" ON "report_execution"("user_id");

-- CreateIndex
CREATE INDEX "report_execution_created_at_idx" ON "report_execution"("created_at");

-- AddForeignKey
ALTER TABLE "report_execution" ADD CONSTRAINT "report_execution_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "report_template"("id") ON DELETE CASCADE ON UPDATE CASCADE;
