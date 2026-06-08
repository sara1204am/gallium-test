-- CreateTable
CREATE TABLE "user_ai_settings" (
    "id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "api_key_enc" TEXT,
    "base_url" VARCHAR(500),
    "model" VARCHAR(100),
    "embedding_model" VARCHAR(100),
    "features_enabled" JSONB NOT NULL DEFAULT '{}',
    "feedback_opt_in" BOOLEAN NOT NULL DEFAULT true,
    "memory_opt_in" BOOLEAN NOT NULL DEFAULT false,
    "history_opt_in" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_ai_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_ai_settings_user_id_key" ON "user_ai_settings"("user_id");

-- AddForeignKey
ALTER TABLE "user_ai_settings" ADD CONSTRAINT "user_ai_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
