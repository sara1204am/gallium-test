import { z } from 'zod';
import {
  BRANDING_PRESETS,
  DATE_FORMATS,
  FONT_FAMILY_IDS,
  LOCALES,
  TIME_FORMATS,
  LOGIN_LAYOUTS,
  PORTAL_LOGIN_LAYOUTS,
  THEME_IDS,
  THEME_MODES,
  UPLOAD_FIELDS,
} from '../../system-settings/constants';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{3,8}$/, 'hex_color');
const cssLength = z.string().regex(/^\d+(\.\d+)?(px|rem|em)$/, 'css_length');
const storageKey = z.string().min(1).max(512);

export const themeTokensSchema = z.object({
  primary: hexColor,
  primaryFg: hexColor,
  bg: hexColor,
  fg: hexColor,
  border: hexColor,
  muted: hexColor,
  danger: hexColor,
  radius: cssLength,
}).strict();
export type ThemeTokens = z.infer<typeof themeTokensSchema>;

export const themesUpdateSchema = z.object({
  defaultId: z.enum(THEME_IDS),
  mode: z.enum(THEME_MODES),
  customColors: themeTokensSchema.optional(),
}).strict();
export type ThemesUpdateInput = z.infer<typeof themesUpdateSchema>;

export const languageUpdateSchema = z.object({
  locale: z.enum(LOCALES),
}).strict();
export type LanguageUpdateInput = z.infer<typeof languageUpdateSchema>;

export const brandingUpdateSchema = z.object({
  logoHKey: storageKey.nullable(),
  logoVKey: storageKey.nullable(),
  faviconKey: storageKey.nullable(),
  presetId: z.enum(BRANDING_PRESETS).nullable(),
  platformName: z.string().min(1).max(64),
}).strict().refine(
  (v) => !(v.presetId && (v.logoHKey || v.logoVKey)),
  { message: 'preset_and_custom_logo_conflict' },
);
export type BrandingUpdateInput = z.infer<typeof brandingUpdateSchema>;

export const loginUpdateSchema = z.object({
  layout: z.enum(LOGIN_LAYOUTS),
  solidColor: hexColor,
  overlayText: z.string().max(280),
  imageKeys: z.array(storageKey).max(6),
  showPasskey: z.boolean(),
  showForgot: z.boolean(),
  showRemember: z.boolean(),
  showBeneficiary: z.boolean(),
}).strict();
export type LoginUpdateInput = z.infer<typeof loginUpdateSchema>;

export const portalUpdateSchema = z.object({
  layout: z.enum(PORTAL_LOGIN_LAYOUTS),
  gradientFrom: hexColor,
  gradientTo: hexColor,
  imageKeys: z.array(storageKey).max(6),
  overlayText: z.string().max(280),
  showSignup: z.boolean(),
}).strict();
export type PortalUpdateInput = z.infer<typeof portalUpdateSchema>;


export const uploadFieldSchema = z.enum(UPLOAD_FIELDS);
export type UploadFieldInput = z.infer<typeof uploadFieldSchema>;

// ─── Runtime sections (waves A/B/C) — .strict() + cross-field invariants (D6) ─

export const uploadsUpdateSchema = z
  .object({
    upload_max_bytes_branding: z.number().int().min(1).max(25),
    upload_max_bytes_dms: z.number().int().min(5).max(500),
    upload_max_avatar_size: z.number().int().min(1).max(20),
  })
  .strict();
export type UploadsUpdateInput = z.infer<typeof uploadsUpdateSchema>;

export const searchUpdateSchema = z
  .object({
    search_min_chars: z.number().int().min(1).max(10),
    search_default_limit: z.number().int().min(5).max(100),
    search_max_limit: z.number().int().min(10).max(500),
    page_size_default: z.number().int().min(5).max(200),
    page_size_max: z.number().int().min(10).max(500),
    export_row_cap: z.number().int().min(100).max(1_000_000),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      !(
        v.search_max_limit >= v.search_default_limit &&
        v.search_default_limit >= v.search_min_chars
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'search_limits_order',
        path: ['search_max_limit'],
      });
    }
    if (v.page_size_max < v.page_size_default) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'page_size_order',
        path: ['page_size_max'],
      });
    }
  });
export type SearchUpdateInput = z.infer<typeof searchUpdateSchema>;

export const uxUpdateSchema = z
  .object({
    ux_font_family: z.enum(FONT_FAMILY_IDS),
    ux_enable_transitions: z.boolean(),
    ux_disable_external_avatars: z.boolean(),
  })
  .strict();
export type UxUpdateInput = z.infer<typeof uxUpdateSchema>;

export const performanceUpdateSchema = z
  .object({
    cache_ttl_catalog: z.number().int().min(0).max(86_400),
    cache_ttl_beneficiary: z.number().int().min(0).max(86_400),
    cache_catalog_client_max_age_ms: z.number().int().min(0).max(2_592_000_000),
    cache_search_ttl: z.number().int().min(0).max(3_600),
  })
  .strict();
export type PerformanceUpdateInput = z.infer<typeof performanceUpdateSchema>;

// IANA timezone: accepted iff the runtime ICU can construct a formatter for it.
const ianaTimezone = z.string().min(1).max(64).refine((tz) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, 'invalid_timezone');

export const localizationUpdateSchema = z
  .object({
    loc_date_format: z.enum(DATE_FORMATS),
    loc_time_format: z.enum(TIME_FORMATS),
    loc_timezone: ianaTimezone,
  })
  .strict();
export type LocalizationUpdateInput = z.infer<typeof localizationUpdateSchema>;

// NOTE: Access (token TTLs + idle) is DEFERRED — wiring it requires an auth-core
// refactor (jwt.ts), and the Localization phone region was removed (no consumer).
