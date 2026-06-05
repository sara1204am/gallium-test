-- AlterTable
ALTER TABLE "sync_op_log" ADD COLUMN     "app_version" VARCHAR(20),
ADD COLUMN     "client_meta" JSONB;
