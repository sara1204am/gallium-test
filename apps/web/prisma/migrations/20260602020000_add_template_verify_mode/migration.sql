-- Per-template verification UX (brief §8.5, finding C-6).
-- 'preview' (default) shows the document on the public /verify page; 'confirm'
-- only confirms the signature validity without exposing the document.
ALTER TABLE "report_template_v2" ADD COLUMN "verify_mode" VARCHAR(20) NOT NULL DEFAULT 'preview';
