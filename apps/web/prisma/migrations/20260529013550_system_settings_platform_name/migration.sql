INSERT INTO "system_setting" ("key", "value", "updated_by") VALUES
  ('platform_name', '"Gallium"', 'system')
ON CONFLICT ("key") DO NOTHING;
