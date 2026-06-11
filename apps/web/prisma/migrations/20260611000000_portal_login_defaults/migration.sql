-- Portal login system settings defaults (idempotent)
INSERT INTO "system_setting" ("key", "value", "updated_by") VALUES
  ('portal_layout', '"split-card"', 'system'),
  ('portal_brand_gradient_from', '"#2563eb"', 'system'),
  ('portal_brand_gradient_to', '"#172554"', 'system'),
  ('portal_brand_image', '[]', 'system'),
  ('portal_brand_overlay_text', '""', 'system'),
  ('portal_show_signup', 'false', 'system')
ON CONFLICT ("key") DO NOTHING;
