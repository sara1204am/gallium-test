-- AlterTable
ALTER TABLE "user_login_log" RENAME COLUMN "jwt_token" TO "jti";
ALTER TABLE "user_login_log" ALTER COLUMN "jti" TYPE VARCHAR(64);
-- Backfill: borramos valores existentes porque no podemos recuperar el jti del JWT hasheado
UPDATE "user_login_log" SET "jti" = NULL WHERE "jti" IS NOT NULL;
