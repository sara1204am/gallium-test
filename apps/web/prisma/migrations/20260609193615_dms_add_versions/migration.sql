-- AlterTable
ALTER TABLE "dms" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "dms_version" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "document_id" VARCHAR(50) NOT NULL,
    "version" INTEGER NOT NULL,
    "file_name" VARCHAR(100) NOT NULL,
    "file_path" VARCHAR(200) NOT NULL,
    "file_size" DECIMAL(10,2),
    "file_mime" VARCHAR(100),
    "scan_status" VARCHAR(20) DEFAULT 'PENDING',
    "user_id" VARCHAR(50) NOT NULL,

    CONSTRAINT "dms_version_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "dms_version_document_id_idx" ON "dms_version"("document_id");

-- CreateIndex
CREATE UNIQUE INDEX "dms_version_doc_version_uq" ON "dms_version"("document_id", "version");

-- AddForeignKey
ALTER TABLE "dms_version" ADD CONSTRAINT "dms_version_dms_ibfk_1" FOREIGN KEY ("document_id") REFERENCES "dms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: snapshot every existing document as its version 1 so the history
-- view and version download work for pre-existing rows. The id is derived from
-- the document id (truncated to 50 chars) to keep this migration idempotent on
-- re-run via the ON CONFLICT guard against the (document_id, version) unique.
INSERT INTO "dms_version" ("id", "created_at", "document_id", "version", "file_name", "file_path", "file_size", "file_mime", "scan_status", "user_id")
SELECT
    LEFT("id" || '-v1', 50),
    COALESCE("created_at", CURRENT_TIMESTAMP),
    "id",
    1,
    "file_name",
    "file_path",
    "file_size",
    "file_mime",
    COALESCE("scan_status", 'CLEAN'),
    "user_id"
FROM "dms"
ON CONFLICT ("document_id", "version") DO NOTHING;
