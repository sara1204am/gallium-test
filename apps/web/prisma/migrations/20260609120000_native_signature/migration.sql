ALTER TABLE "report_template_v2" ADD COLUMN "requires_interactive_signature" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "report_signature" ADD COLUMN "signer_user_id" VARCHAR(50);
ALTER TABLE "report_signature" ALTER COLUMN "submitter_email" DROP NOT NULL;
ALTER TABLE "report_signature" ALTER COLUMN "submitter_name" DROP NOT NULL;
ALTER TABLE "report_signature" ALTER COLUMN "sign_url" DROP NOT NULL;
ALTER TABLE "report_signature" ALTER COLUMN "submission_id" DROP NOT NULL;
ALTER TABLE "report_signature" ALTER COLUMN "provider" SET DEFAULT 'native';
