-- I1: entity_audit_log — async audit trail for all Prisma writes.
CREATE TABLE "entity_audit_log" (
  "id"         VARCHAR(50)  NOT NULL,
  "model"      VARCHAR(80)  NOT NULL,
  "entity_id"  VARCHAR(50)  NOT NULL,
  "operation"  VARCHAR(20)  NOT NULL,
  "user_id"    VARCHAR(50),
  "diff_json"  JSONB,
  "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "entity_audit_log_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "entity_audit_log_model_entity_idx" ON "entity_audit_log"("model", "entity_id", "created_at" DESC);
CREATE INDEX "entity_audit_log_user_idx"         ON "entity_audit_log"("user_id", "created_at" DESC);
CREATE INDEX "entity_audit_log_created_at_idx"   ON "entity_audit_log"("created_at" DESC);
