-- Create system_setting table
CREATE TABLE "system_setting" (
    "key" VARCHAR(64) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" VARCHAR(50) NOT NULL,
    CONSTRAINT "system_setting_pkey" PRIMARY KEY ("key")
);

-- Backfill: if a global app_theme exists, copy its colors into theme_custom
INSERT INTO "system_setting" ("key", "value", "updated_by")
SELECT
  'theme_custom',
  jsonb_build_object(
    'primary',    "primary",
    'primaryFg',  "primary_fg",
    'bg',         "bg",
    'fg',         "fg",
    'border',     "border",
    'muted',      "muted",
    'danger',     "danger",
    'radius',     "radius"
  ),
  COALESCE("updated_by", 'system')
FROM "app_theme"
WHERE "office_id" IS NULL
LIMIT 1
ON CONFLICT ("key") DO NOTHING;

-- Defaults for all 13 canonical keys (idempotent)
INSERT INTO "system_setting" ("key", "value", "updated_by") VALUES
  ('theme_default',          '"default"',     'system'),
  ('theme_mode',              '"light"',       'system'),
  ('default_locale',          '"es"',          'system'),
  ('branding_logo_h',         'null',          'system'),
  ('branding_logo_v',         'null',          'system'),
  ('branding_favicon',        'null',          'system'),
  ('branding_favicon_sizes',  'null',          'system'),
  ('branding_preset',         'null',          'system'),
  ('login_layout',            '"split-right"', 'system'),
  ('login_solid_color',       '"#2563eb"',     'system'),
  ('login_overlay_text',      '""',            'system'),
  ('login_images',            '[]',            'system'),
  ('consent_style',           '{"cardBg":"#ffffff","cardFg":"#0f172a","accentColor":"#2563eb","borderColor":"#e2e8f0","fontFamily":"system-ui, -apple-system, sans-serif","showLogo":true,"bannerUrl":null}', 'system')
ON CONFLICT ("key") DO NOTHING;

-- Defaults for theme_custom only when not backfilled above
INSERT INTO "system_setting" ("key", "value", "updated_by") VALUES
  ('theme_custom', '{"primary":"#2563eb","primaryFg":"#ffffff","bg":"#ffffff","fg":"#0f172a","border":"#e2e8f0","muted":"#64748b","danger":"#ef4444","radius":"6px"}', 'system')
ON CONFLICT ("key") DO NOTHING;

-- Drop legacy app_theme table
DROP TABLE "app_theme";
