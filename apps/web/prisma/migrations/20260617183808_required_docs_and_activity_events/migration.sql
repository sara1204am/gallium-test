-- CreateTable
CREATE TABLE "center_required_doc" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "center_id" VARCHAR(50) NOT NULL,
    "dms_def_id" VARCHAR(50) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "center_required_doc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_required_doc" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "service_id" VARCHAR(50) NOT NULL,
    "dms_def_id" VARCHAR(50) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "service_required_doc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_event" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "activity_id" VARCHAR(50) NOT NULL,
    "center_id" VARCHAR(50),
    "service_id" VARCHAR(50),
    "session_id" VARCHAR(50),
    "specialist_id" VARCHAR(50),
    "hours" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "hours_kind" VARCHAR(20) NOT NULL DEFAULT 'direct',
    "event_date" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "created_by" VARCHAR(50),

    CONSTRAINT "activity_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "center_required_doc_center_id_idx" ON "center_required_doc"("center_id");

-- CreateIndex
CREATE INDEX "center_required_doc_dms_def_id_idx" ON "center_required_doc"("dms_def_id");

-- CreateIndex
CREATE UNIQUE INDEX "center_required_doc_center_id_dms_def_id_key" ON "center_required_doc"("center_id", "dms_def_id");

-- CreateIndex
CREATE INDEX "service_required_doc_service_id_idx" ON "service_required_doc"("service_id");

-- CreateIndex
CREATE INDEX "service_required_doc_dms_def_id_idx" ON "service_required_doc"("dms_def_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_required_doc_service_id_dms_def_id_key" ON "service_required_doc"("service_id", "dms_def_id");

-- CreateIndex
CREATE INDEX "activity_event_beneficiary_id_idx" ON "activity_event"("beneficiary_id");

-- CreateIndex
CREATE INDEX "activity_event_activity_id_idx" ON "activity_event"("activity_id");

-- CreateIndex
CREATE INDEX "activity_event_center_id_idx" ON "activity_event"("center_id");

-- CreateIndex
CREATE INDEX "activity_event_session_id_idx" ON "activity_event"("session_id");

-- CreateIndex
CREATE INDEX "activity_event_event_date_idx" ON "activity_event"("event_date");

-- AddForeignKey
ALTER TABLE "center_required_doc" ADD CONSTRAINT "center_required_doc_center_id_fkey" FOREIGN KEY ("center_id") REFERENCES "center"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "center_required_doc" ADD CONSTRAINT "center_required_doc_dms_def_id_fkey" FOREIGN KEY ("dms_def_id") REFERENCES "dms_def"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_required_doc" ADD CONSTRAINT "service_required_doc_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_required_doc" ADD CONSTRAINT "service_required_doc_dms_def_id_fkey" FOREIGN KEY ("dms_def_id") REFERENCES "dms_def"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_event" ADD CONSTRAINT "activity_event_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_event" ADD CONSTRAINT "activity_event_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "activity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
