-- Draft/publish decoupling + integer versioning for the reports module.
-- Additive only (all new columns nullable) so existing rows keep working.

-- 1. Pointer from a template to the version snapshot currently served to end users.
ALTER TABLE "report_template_v2" ADD COLUMN "published_version_id" VARCHAR(50);

-- 2. Full render-input snapshot on each published version (canvas_json already existed).
ALTER TABLE "report_template_version" ADD COLUMN "datasources" JSONB;
ALTER TABLE "report_template_version" ADD COLUMN "parameters" JSONB;
ALTER TABLE "report_template_version" ADD COLUMN "engine" VARCHAR(20);
ALTER TABLE "report_template_version" ADD COLUMN "requires_signature" BOOLEAN;
ALTER TABLE "report_template_version" ADD COLUMN "requires_docuseal_signature" BOOLEAN;
ALTER TABLE "report_template_version" ADD COLUMN "signature_reason" VARCHAR(200);
ALTER TABLE "report_template_version" ADD COLUMN "verify_mode" VARCHAR(20);

-- 3. Audit link: which published version produced a generated report.
ALTER TABLE "generated_report" ADD COLUMN "template_version_id" VARCHAR(50);

-- 4. Backfill: every already-published template gets an initial v1 snapshot and a
--    pointer to it, so end-user generation keeps working after this change.
DO $$
DECLARE r RECORD; vid varchar(50);
BEGIN
  FOR r IN SELECT * FROM report_template_v2 WHERE is_published = true AND published_version_id IS NULL LOOP
    vid := gen_random_uuid()::text;
    INSERT INTO report_template_version
      (id, template_id, version, canvas_json, datasources, parameters, engine, requires_signature, requires_docuseal_signature, signature_reason, verify_mode, changelog, created_by, created_at)
    VALUES
      (vid, r.id, r.version, r.canvas_json, r.datasources, r.parameters, r.engine, r.requires_signature, r.requires_docuseal_signature, r.signature_reason, r.verify_mode, 'Backfill: initial published snapshot', r.owner_id, now());
    UPDATE report_template_v2 SET published_version_id = vid WHERE id = r.id;
  END LOOP;
END $$;
