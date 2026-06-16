-- CreateTable: registry of admin-initiated "archive & delete" log purges.
CREATE TABLE "log_deletion_archive" (
    "id" VARCHAR(50) NOT NULL,
    "model" VARCHAR(50) NOT NULL,
    "from_date" TIMESTAMP(3) NOT NULL,
    "to_date" TIMESTAMP(3) NOT NULL,
    "deleted_count" INTEGER NOT NULL DEFAULT 0,
    "archive_key" VARCHAR(255) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "reason" TEXT NOT NULL,
    "deleted_by_id" VARCHAR(50),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "log_deletion_archive_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "log_deletion_archive_model_idx" ON "log_deletion_archive"("model");
CREATE INDEX "log_deletion_archive_created_at_idx" ON "log_deletion_archive"("created_at" DESC);
