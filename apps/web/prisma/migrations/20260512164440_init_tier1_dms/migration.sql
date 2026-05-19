-- CreateTable
CREATE TABLE "dms_def" (
    "id" VARCHAR(50) NOT NULL,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "soft_delete" BOOLEAN DEFAULT false,

    CONSTRAINT "dms_def_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dms" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN DEFAULT false,
    "user_id" VARCHAR(50) NOT NULL,
    "dms_def_id" VARCHAR(50),
    "model" VARCHAR(100) NOT NULL,
    "model_id" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "category_ct" VARCHAR(100),
    "description" TEXT,
    "file_name" VARCHAR(100) NOT NULL,
    "file_path" VARCHAR(200) NOT NULL,
    "file_size" DECIMAL(10,2),
    "file_mime" VARCHAR(100),
    "scan_status" VARCHAR(20) DEFAULT 'PENDING',
    "group_id" VARCHAR(50),

    CONSTRAINT "dms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dms_log" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" VARCHAR(50) NOT NULL,
    "ip_address" VARCHAR(45) NOT NULL,
    "document_id" VARCHAR(50) NOT NULL,
    "action_type" VARCHAR(50) NOT NULL,
    "model" VARCHAR(100) NOT NULL,
    "model_id" VARCHAR(50) NOT NULL,
    "file_name" VARCHAR(100),
    "success" BOOLEAN NOT NULL DEFAULT true,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "dms_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "dms_def_id" ON "dms"("dms_def_id");

-- CreateIndex
CREATE INDEX "dms_user_id_idx" ON "dms"("user_id");

-- CreateIndex
CREATE INDEX "dms_model_idx" ON "dms"("model", "model_id");

-- CreateIndex
CREATE INDEX "dms_category_ct_idx" ON "dms"("category_ct");

-- CreateIndex
CREATE INDEX "dms_log_user_id" ON "dms_log"("user_id");

-- CreateIndex
CREATE INDEX "dms_log_document_id" ON "dms_log"("document_id");

-- CreateIndex
CREATE INDEX "dms_log_model" ON "dms_log"("model");

-- CreateIndex
CREATE INDEX "dms_log_model_id" ON "dms_log"("model_id");

-- CreateIndex
CREATE INDEX "dms_log_action_type" ON "dms_log"("action_type");

-- CreateIndex
CREATE INDEX "dms_log_created_at" ON "dms_log"("created_at");

-- AddForeignKey
ALTER TABLE "dms" ADD CONSTRAINT "user_dms_ibfk_1" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dms_log" ADD CONSTRAINT "dms_log_user_ibfk_1" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
