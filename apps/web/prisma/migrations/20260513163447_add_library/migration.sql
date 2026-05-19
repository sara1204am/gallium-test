-- CreateTable
CREATE TABLE "library" (
    "id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "type" VARCHAR(50) NOT NULL,
    "file_name" VARCHAR(255),
    "file_size" INTEGER,
    "file_key" VARCHAR(500),
    "file_mime" VARCHAR(100),
    "url" TEXT,
    "embed_code" TEXT,
    "category_ct" VARCHAR(100),
    "tags" JSONB,
    "quick_link" VARCHAR(255),
    "status" VARCHAR(50) NOT NULL DEFAULT 'draft',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "view_count" INTEGER NOT NULL DEFAULT 0,
    "download_count" INTEGER NOT NULL DEFAULT 0,
    "office_id" VARCHAR(50),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "created_by" VARCHAR(50) NOT NULL,
    "updated_by" VARCHAR(50),
    "expires_at" TIMESTAMP(0),
    "scan_status" VARCHAR(50) DEFAULT 'PENDING',
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "library_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "library_log" (
    "id" VARCHAR(50) NOT NULL,
    "library_id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50),
    "ip_address" VARCHAR(45),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "action_type" VARCHAR(50) NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "library_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "library_attachment" (
    "id" VARCHAR(50) NOT NULL,
    "library_id" VARCHAR(50) NOT NULL,
    "entity_type" VARCHAR(50) NOT NULL,
    "entity_id" VARCHAR(50) NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" VARCHAR(50) NOT NULL,

    CONSTRAINT "library_attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "library_progress" (
    "id" VARCHAR(50) NOT NULL,
    "library_id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "progress_pct" INTEGER NOT NULL DEFAULT 0,
    "last_position" JSONB,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "library_progress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "library_quick_link_key" ON "library"("quick_link");

-- CreateIndex
CREATE INDEX "library_type_idx" ON "library"("type");

-- CreateIndex
CREATE INDEX "library_status_idx" ON "library"("status");

-- CreateIndex
CREATE INDEX "library_category_ct_idx" ON "library"("category_ct");

-- CreateIndex
CREATE INDEX "library_office_id_idx" ON "library"("office_id");

-- CreateIndex
CREATE INDEX "library_soft_delete_idx" ON "library"("soft_delete");

-- CreateIndex
CREATE INDEX "library_expires_at_idx" ON "library"("expires_at");

-- CreateIndex
CREATE INDEX "library_log_library_id_idx" ON "library_log"("library_id");

-- CreateIndex
CREATE INDEX "library_log_user_id_idx" ON "library_log"("user_id");

-- CreateIndex
CREATE INDEX "library_log_created_at_idx" ON "library_log"("created_at");

-- CreateIndex
CREATE INDEX "library_log_action_type_idx" ON "library_log"("action_type");

-- CreateIndex
CREATE INDEX "library_attachment_entity_type_entity_id_idx" ON "library_attachment"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "library_attachment_library_id_idx" ON "library_attachment"("library_id");

-- CreateIndex
CREATE UNIQUE INDEX "library_attachment_library_id_entity_type_entity_id_key" ON "library_attachment"("library_id", "entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "library_progress_library_id_idx" ON "library_progress"("library_id");

-- CreateIndex
CREATE INDEX "library_progress_user_id_idx" ON "library_progress"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "library_progress_library_id_user_id_key" ON "library_progress"("library_id", "user_id");

-- AddForeignKey
ALTER TABLE "library_log" ADD CONSTRAINT "library_log_library_id_fkey" FOREIGN KEY ("library_id") REFERENCES "library"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_attachment" ADD CONSTRAINT "library_attachment_library_id_fkey" FOREIGN KEY ("library_id") REFERENCES "library"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_progress" ADD CONSTRAINT "library_progress_library_id_fkey" FOREIGN KEY ("library_id") REFERENCES "library"("id") ON DELETE CASCADE ON UPDATE CASCADE;
