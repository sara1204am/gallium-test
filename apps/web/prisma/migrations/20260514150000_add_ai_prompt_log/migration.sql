CREATE TABLE "ai_prompt_log" (
  "id"            VARCHAR(50)  NOT NULL,
  "user_id"       VARCHAR(50),
  "feature"       VARCHAR(50)  NOT NULL,
  "model"         VARCHAR(100) NOT NULL,
  "input_tokens"  INTEGER      NOT NULL DEFAULT 0,
  "output_tokens" INTEGER      NOT NULL DEFAULT 0,
  "duration_ms"   INTEGER      NOT NULL DEFAULT 0,
  "status"        VARCHAR(20)  NOT NULL DEFAULT 'ok',
  "created_at"    TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_prompt_log_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ai_prompt_log_user_created_idx" ON "ai_prompt_log"("user_id", "created_at" DESC);
CREATE INDEX "ai_prompt_log_feature_idx"      ON "ai_prompt_log"("feature");
CREATE INDEX "ai_prompt_log_created_at_idx"   ON "ai_prompt_log"("created_at");
