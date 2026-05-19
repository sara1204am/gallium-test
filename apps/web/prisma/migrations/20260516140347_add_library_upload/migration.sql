-- AlterTable
ALTER TABLE "library" ADD COLUMN     "file_version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "library_file_version" (
    "id" VARCHAR(50) NOT NULL,
    "library_id" VARCHAR(50) NOT NULL,
    "version" INTEGER NOT NULL,
    "file_key" VARCHAR(500) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "file_size" INTEGER NOT NULL,
    "file_mime" VARCHAR(100) NOT NULL,
    "scan_status" VARCHAR(50),
    "replaced_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replaced_by" VARCHAR(50) NOT NULL,

    CONSTRAINT "library_file_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "library_upload_session" (
    "id" VARCHAR(50) NOT NULL,
    "library_id" VARCHAR(50) NOT NULL,
    "upload_id" VARCHAR(255) NOT NULL,
    "file_key" VARCHAR(500) NOT NULL,
    "file_mime" VARCHAR(100) NOT NULL,
    "file_size" INTEGER NOT NULL,
    "part_size" INTEGER NOT NULL,
    "total_parts" INTEGER NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "kind" VARCHAR(20) NOT NULL DEFAULT 'create',
    "created_by" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "library_upload_session_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "library_file_version_library_id_idx" ON "library_file_version"("library_id");

-- CreateIndex
CREATE UNIQUE INDEX "library_file_version_library_id_version_key" ON "library_file_version"("library_id", "version");

-- CreateIndex
CREATE INDEX "library_upload_session_library_id_idx" ON "library_upload_session"("library_id");

-- CreateIndex
CREATE INDEX "library_upload_session_status_idx" ON "library_upload_session"("status");

-- CreateIndex
CREATE INDEX "library_upload_session_expires_at_idx" ON "library_upload_session"("expires_at");

-- AddForeignKey
ALTER TABLE "library_file_version" ADD CONSTRAINT "library_file_version_library_id_fkey" FOREIGN KEY ("library_id") REFERENCES "library"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_upload_session" ADD CONSTRAINT "library_upload_session_library_id_fkey" FOREIGN KEY ("library_id") REFERENCES "library"("id") ON DELETE CASCADE ON UPDATE CASCADE;
