import { z } from 'zod';
import {
  BRANDING_PRESETS,
  LOCALES,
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
