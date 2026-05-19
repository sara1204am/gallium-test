-- AlterTable
ALTER TABLE "report_definition" ADD COLUMN     "kind" VARCHAR(20) NOT NULL DEFAULT 'report',
ADD COLUMN     "tags" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "thumbnail" VARCHAR(255);
