// Canonical key list for system_setting rows. Used by repository for bulk reads
// and by Zod schemas to constrain the upload `field` enum.

export const SYSTEM_SETTING_KEYS = [
  'theme_default',
  'theme_mode',
  'theme_custom',
  'default_locale',
  'branding_logo_h',
  'branding_logo_v',
  'branding_favicon',
  'branding_favicon_sizes',
  'branding_preset',
  'platform_name',
  'login_layout',
  'login_solid_color',
  'login_overlay_text',
  'login_images',
  'login_show_passkey',
  'login_show_forgot',
  'login_show_remember',
  'login_show_beneficiary',
  'portal_layout',
  'portal_brand_gradient_from',
  'portal_brand_gradient_to',
  'portal_brand_image',
  'portal_brand_overlay_text',
  'portal_show_signup',
  // ── Runtime settings (waves A/B/C) — read on the server per request ──────────
  // Uploads (MB)
  'upload_max_bytes_branding',
  'upload_max_bytes_dms',
  'upload_max_avatar_size',
  // Search / pagination / export
  'search_min_chars',
  'search_default_limit',
  'search_max_limit',
  'page_size_default',
  'page_size_max',
  'export_row_cap',
  // UX
  'ux_font_family',
  'ux_enable_transitions',
  'ux_disable_external_avatars',
  // Cache & performance
  'cache_ttl_catalog',
  'cache_ttl_beneficiary',
  'cache_catalog_client_max_age_ms',
  'cache_search_ttl',
  // Localization — date/time formats + timezone (consumed by lib/format/datetime.ts).
  'loc_date_format',
  'loc_time_format',
  'loc_timezone',
  // NOTE: Access (token TTLs + idle) is DEFERRED (auth-core refactor). The
  // Localization phone region was removed: no live consumer.
] as const;

export const DEFAULT_PLATFORM_NAME = 'Gallium' as const;

// Login form feature toggles. Default ON so existing installs keep the full
// sign-in form until an admin opts an element out.
export const DEFAULT_LOGIN_FLAGS = {
  showPasskey: true,
  showForgot: true,
  showRemember: true,
  showBeneficiary: true,
} as const;

// Portal login feature toggles. Default OFF so the admin must opt-in explicitly.
export const DEFAULT_PORTAL_FLAGS = {
  showSignup: false,
} as const;

export const PORTAL_LOGIN_LAYOUTS = ['split-card', 'centered-card'] as const;
export type PortalLoginLayout = (typeof PORTAL_LOGIN_LAYOUTS)[number];

export type SystemSettingKey = (typeof SYSTEM_SETTING_KEYS)[number];

export const THEME_IDS = ['default', 'ocean', 'forest', 'sunset', 'custom'] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const THEME_MODES = ['light', 'dark'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const LOCALES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'] as const;
export type LocaleCode = (typeof LOCALES)[number];

export const LOGIN_LAYOUTS = [
  'split-left',
  'split-right',
  'fullbg-modal',
  'solid-color-modal',
] as const;
export type LoginLayout = (typeof LOGIN_LAYOUTS)[number];

export const BRANDING_PRESETS = [
  'filled',
  'outline',
  'gradient',
  'mono',
  'rounded',
  'sharp',
] as const;
export type BrandingPreset = (typeof BRANDING_PRESETS)[number];

export const UPLOAD_FIELDS = [
  'logoH',
  'logoV',
  'favicon',
  'loginImage',
] as const;
export type UploadField = (typeof UPLOAD_FIELDS)[number];

export const FONT_FAMILIES = [
  { id: 'system', label: 'System UI', css: 'system-ui, -apple-system, sans-serif' },
  { id: 'inter', label: 'Inter', css: '"Inter", sans-serif' },
  { id: 'lato', label: 'Lato', css: '"Lato", sans-serif' },
  { id: 'roboto', label: 'Roboto', css: '"Roboto", sans-serif' },
  { id: 'poppins', label: 'Poppins', css: '"Poppins", sans-serif' },
  { id: 'noto', label: 'Noto Sans', css: '"Noto Sans", sans-serif' },
] as const;

export const REDIS_CACHE_KEY = 'system:settings:v1';
export const REDIS_CACHE_TTL_SECONDS = 60;
export const PUBSUB_CHANNEL_UPDATED = 'system_settings:updated';
export const PUBSUB_CHANNEL_THEME = 'theme:updated:global';

export const UPLOAD_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const UPLOAD_ALLOWED_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
] as const;

export const FAVICON_SIZES = [512, 192, 180, 32, 16] as const;
export type FaviconSize = (typeof FAVICON_SIZES)[number];

export const DEFAULT_THEME_CUSTOM = {
  primary: '#2563eb',
  primaryFg: '#ffffff',
  bg: '#ffffff',
  fg: '#0f172a',
  border: '#e2e8f0',
  muted: '#64748b',
  danger: '#ef4444',
  radius: '6px',
} as const;

// ─── Runtime settings (waves A/B/C) ──────────────────────────────────────────
// Server-read settings (upload/search/cache/token limits, etc.). Each default
// below IS the current code constant / env default (D8) — a missing row
// reproduces today's behavior. The matching consumer reads it via
// `getRuntimeSettings()` with this value as the fallback.

export const FONT_FAMILY_IDS = ['system', 'inter', 'lato', 'roboto', 'poppins', 'noto'] as const;
export type FontFamilyId = (typeof FONT_FAMILY_IDS)[number];

export const DATE_FORMATS = ['dmy', 'mdy', 'iso', 'long'] as const;
export const TIME_FORMATS = ['24h', '12h'] as const;

export const RUNTIME_DEFAULTS = {
  // Uploads — MB (consumers convert to bytes).
  upload_max_bytes_branding: 2, //  = UPLOAD_MAX_BYTES (2 MB)
  upload_max_bytes_dms: 100,
  upload_max_avatar_size: 5, //     = PROFILE_PHOTO_MAX_BYTES (5 MB)
  // Search / pagination / export.
  search_min_chars: 2,
  search_default_limit: 20,
  search_max_limit: 50, //          canonical (B1): preserves the schema cap; raising to 100 is a decision
  page_size_default: 25, //         DEFAULT_PAGE_SIZE
  page_size_max: 100, //            MAX_PAGE_SIZE
  export_row_cap: 50000, //         EXPORT_ROW_CAP
  // UX.
  ux_font_family: 'system' as FontFamilyId,
  ux_enable_transitions: true,
  ux_disable_external_avatars: false,
  // Cache & performance.
  cache_ttl_catalog: 600, //        QC_TTL.catalog
  cache_ttl_beneficiary: 30, //     QC_TTL.beneficiary
  cache_catalog_client_max_age_ms: 604_800_000, // 7d (CATALOG_MAX_AGE)
  cache_search_ttl: 45, //          search-cache TTL_SECONDS
  // Localization — defaults reproduce current behavior (long date / 24h / UTC).
  loc_date_format: 'long',
  loc_time_format: '24h',
  loc_timezone: 'UTC',
  // NOTE: Access (token TTLs + idle) is DEFERRED (auth-core refactor). The
  // Localization phone region was removed (no live consumer).
} as const satisfies Record<string, string | number | boolean>;

export type RuntimeSettingKey = keyof typeof RUNTIME_DEFAULTS;

/** Runtime keys whose value is a number (e.g. cache TTLs, limits). */
export type NumericRuntimeKey = {
  [K in RuntimeSettingKey]: (typeof RUNTIME_DEFAULTS)[K] extends number ? K : never;
}[RuntimeSettingKey];

