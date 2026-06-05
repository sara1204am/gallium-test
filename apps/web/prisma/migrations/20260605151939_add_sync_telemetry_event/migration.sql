-- CreateTable
CREATE TABLE "sync_telemetry_event" (
    "id" BIGSERIAL NOT NULL,
    "user_id" VARCHAR(50),
    "device_id" VARCHAR(80),
    "app_version" VARCHAR(20),
    "event" VARCHAR(50) NOT NULL,
    "entity_type" VARCHAR(50),
    "latency_ms" INTEGER,
    "value_num" BIGINT,
    "value_str" VARCHAR(200),
    "metadata" JSONB,
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_telemetry_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sync_telemetry_event_name_idx" ON "sync_telemetry_event"("event", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "sync_telemetry_event_user_idx" ON "sync_telemetry_event"("user_id", "event", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "sync_telemetry_event_occurred_idx" ON "sync_telemetry_event"("occurred_at");
