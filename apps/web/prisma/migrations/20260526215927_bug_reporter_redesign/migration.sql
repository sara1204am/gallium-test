-- AlterTable
ALTER TABLE "bug_report" ADD COLUMN     "steps" TEXT,
ADD COLUMN     "title" VARCHAR(255);

-- CreateTable
CREATE TABLE "bug_report_comment" (
    "id" VARCHAR(50) NOT NULL,
    "bug_report_id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "bug_report_comment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bug_report_assignment" (
    "id" VARCHAR(50) NOT NULL,
    "bug_report_id" VARCHAR(50) NOT NULL,
    "assignee_email" VARCHAR(255) NOT NULL,
    "assignee_name" VARCHAR(255),
    "assigned_by_id" VARCHAR(50) NOT NULL,
    "assigned_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bug_report_assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bug_report_history" (
    "id" VARCHAR(50) NOT NULL,
    "bug_report_id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "from_status" VARCHAR(20) NOT NULL,
    "to_status" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bug_report_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bug_report_analytics_cache" (
    "id" VARCHAR(50) NOT NULL,
    "generated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "data" JSONB NOT NULL,
    "expires_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "bug_report_analytics_cache_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bug_report_comment_report_idx" ON "bug_report_comment"("bug_report_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "bug_report_assignment_bug_report_id_key" ON "bug_report_assignment"("bug_report_id");

-- CreateIndex
CREATE INDEX "bug_report_history_report_idx" ON "bug_report_history"("bug_report_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "bug_report_title_idx" ON "bug_report"("title");

-- AddForeignKey
ALTER TABLE "bug_report_comment" ADD CONSTRAINT "bug_report_comment_bug_report_id_fkey" FOREIGN KEY ("bug_report_id") REFERENCES "bug_report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bug_report_comment" ADD CONSTRAINT "bug_report_comment_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bug_report_assignment" ADD CONSTRAINT "bug_report_assignment_bug_report_id_fkey" FOREIGN KEY ("bug_report_id") REFERENCES "bug_report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bug_report_assignment" ADD CONSTRAINT "bug_report_assignment_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bug_report_history" ADD CONSTRAINT "bug_report_history_bug_report_id_fkey" FOREIGN KEY ("bug_report_id") REFERENCES "bug_report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bug_report_history" ADD CONSTRAINT "bug_report_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
