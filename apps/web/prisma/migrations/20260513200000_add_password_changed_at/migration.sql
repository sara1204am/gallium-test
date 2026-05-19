-- Session-invalidation watermark. NULL on existing rows so legacy/seed
-- accounts keep their sessions valid. New password changes set this
-- column; verifyAccessToken rejects tokens with iat < passwordChangedAt.
ALTER TABLE "user" ADD COLUMN "password_changed_at" TIMESTAMP(3);
