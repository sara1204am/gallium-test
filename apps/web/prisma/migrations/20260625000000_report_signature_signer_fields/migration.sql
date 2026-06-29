-- Native-signature signer identity captured at signing time.
-- signer_role ("cargo") is optional; signer_name mirrors the name shown in the PDF.
ALTER TABLE "report_signature" ADD COLUMN IF NOT EXISTS "signer_name" VARCHAR(200);
ALTER TABLE "report_signature" ADD COLUMN IF NOT EXISTS "signer_role" VARCHAR(120);
