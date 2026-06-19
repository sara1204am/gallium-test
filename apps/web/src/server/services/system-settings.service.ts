import { Prisma } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { findAllSettings, upsertSystemSetting } from '../repositories/system-setting.repository';
import { storage } from '../storage';
import { redis } from '../redis';
import { loadRawSettings, runtimeValue } from '../system-settings/runtime';
import { auditSettingChange } from '../system-settings/audit';
import { RUNTIME_DEFAULTS, type RuntimeSettingKey } from '../system-settings/constants';
import type {
  BrandingUpdateInput,
  LanguageUpdateInput,
  LoginUpdateInput,
  PortalUpdateInput,
  ThemesUpdateInput,
} from '../http/schemas/system-settings';
import {
  PUBSUB_CHANNEL_THEME,
  PUBSUB_CHANNEL_UPDATED,
} from '../system-settings/constants';
import {
  DEFAULT_LOGIN_FLAGS,
  DEFAULT_PLATFORM_NAME,
  DEFAULT_PORTAL_FLAGS,
  DEFAULT_THEME_CUSTOM,
  REDIS_CACHE_KEY,
  type LocaleCode,
  type LoginLayout,
  type BrandingPreset,
  type PortalLoginLayout,
  type SystemSettingKey,
  type ThemeId,
  type ThemeMode,
} from '../system-settings/constants';

// ─── DTOs ────────────────────────────────────────────────────────────────────

export interface ThemeTokensDto {
  primary: string; primaryFg: string; bg: string; fg: string;
  border: string; muted: string; danger: string; radius: string;
}
export interface ThemesDto {
  defaultId: ThemeId;
  mode: ThemeMode;
  customColors: ThemeTokensDto;
}
export interface LanguageDto { locale: LocaleCode; }
export interface BrandingDto {
  logoH: string | null;
  logoV: string | null;
  favicon: string | null;
  faviconSizes: Record<'512' | '192' | '180' | '32' | '16', string> | null;
  preset: BrandingPreset | null;
  platformName: string;
}
export interface LoginDto {
  layout: LoginLayout;
  solidColor: string;
  overlayText: string;
  imageUrls: string[];
  showPasskey: boolean;
  showForgot: boolean;
  showRemember: boolean;
  showBeneficiary: boolean;
}
export interface PortalDto {
  layout: PortalLoginLayout;
  gradientFrom: string;
  gradientTo: string;
  imageKeys: string[];
  imageUrls: string[];
  overlayText: string;
  showSignup: boolean;
}
/** The 27 runtime settings, each resolved to its stored value or code default. */
export type RuntimeSettingsDto = { [K in RuntimeSettingKey]: (typeof RUNTIME_DEFAULTS)[K] };

export interface AllSettingsDto {
  themes: ThemesDto;
  language: LanguageDto;
  branding: BrandingDto;
  login: LoginDto;
  portal: PortalDto;
  runtime: RuntimeSettingsDto;
}

// ─── Internal cache ──────────────────────────────────────────────────────────

type RawSettings = Partial<Record<SystemSettingKey, Prisma.JsonValue>>;

async function loadRaw(ctx: RequestContext): Promise<RawSettings> {
  // Shares the exact cache read (and the `system:settings:v1` key) with the
  // runtime reader (`getRuntimeSettings`) so the UI DTO and server-side
  // consumers never observe a divergent snapshot (D3 — one cache, no 2nd layer).
  return (await loadRawSettings(ctx)) as RawSettings;
}

function s(raw: RawSettings, key: SystemSettingKey): unknown {
  return raw[key] ?? null;
}

/** Snapshot the prior values of `keys` for an audit diff (D7). */
function pickKeys(raw: RawSettings, keys: SystemSettingKey[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    if (raw[k] !== undefined && raw[k] !== null) out[k] = raw[k];
  }
  return out;
}

// ─── Storage key → URL resolution ────────────────────────────────────────────

const URL_TTL_SECONDS = 24 * 60 * 60;

async function resolveKey(key: string | null): Promise<string | null> {
  if (!key) return null;
  return storage.presign(key, 'get', URL_TTL_SECONDS);
}

async function resolveFaviconSizes(
  sizes: RawSettings['branding_favicon_sizes'],
): Promise<BrandingDto['faviconSizes']> {
  if (!sizes || typeof sizes !== 'object' || Array.isArray(sizes)) return null;
  const obj = sizes as Record<string, string>;
  const out: Record<string, string> = {};
  for (const size of ['512', '192', '180', '32', '16'] as const) {
    const k = obj[size];
    if (!k) return null;
    out[size] = await storage.presign(k, 'get', URL_TTL_SECONDS);
  }
  return out as BrandingDto['faviconSizes'];
}

// ─── Read paths ──────────────────────────────────────────────────────────────

export async function getAllSystemSettings(ctx: RequestContext): Promise<AllSettingsDto> {
  const raw = await loadRaw(ctx);
  const themes: ThemesDto = {
    defaultId: (s(raw, 'theme_default') as ThemeId) ?? 'default',
    mode: (s(raw, 'theme_mode') as ThemeMode) ?? 'light',
    customColors: (s(raw, 'theme_custom') as ThemeTokensDto) ?? { ...DEFAULT_THEME_CUSTOM },
  };
  const language: LanguageDto = { locale: (s(raw, 'default_locale') as LocaleCode) ?? 'es' };

  const branding: BrandingDto = {
    logoH: await resolveKey(s(raw, 'branding_logo_h') as string | null),
    logoV: await resolveKey(s(raw, 'branding_logo_v') as string | null),
    favicon: await resolveKey(s(raw, 'branding_favicon') as string | null),
    faviconSizes: await resolveFaviconSizes(s(raw, 'branding_favicon_sizes') as RawSettings['branding_favicon_sizes']),
    preset: (s(raw, 'branding_preset') as BrandingPreset | null) ?? null,
    platformName: (s(raw, 'platform_name') as string | null) ?? DEFAULT_PLATFORM_NAME,
  };

  const imageKeys = (s(raw, 'login_images') as string[]) ?? [];
  const imageUrls: string[] = [];
  for (const k of imageKeys) {
    const url = await resolveKey(k);
    if (url) imageUrls.push(url);
  }
  const login: LoginDto = {
    layout: (s(raw, 'login_layout') as LoginLayout) ?? 'split-right',
    solidColor: (s(raw, 'login_solid_color') as string) ?? '#2563eb',
    overlayText: (s(raw, 'login_overlay_text') as string) ?? '',
    imageUrls,
    showPasskey: (s(raw, 'login_show_passkey') as boolean | null) ?? DEFAULT_LOGIN_FLAGS.showPasskey,
    showForgot: (s(raw, 'login_show_forgot') as boolean | null) ?? DEFAULT_LOGIN_FLAGS.showForgot,
    showRemember: (s(raw, 'login_show_remember') as boolean | null) ?? DEFAULT_LOGIN_FLAGS.showRemember,
    showBeneficiary: (s(raw, 'login_show_beneficiary') as boolean | null) ?? DEFAULT_LOGIN_FLAGS.showBeneficiary,
  };

  const imageKeysPortal: string[] = (s(raw, 'portal_brand_image') as string[]) ?? [];
  const imageUrlsPortal: string[] = [];
  for (const k of imageKeysPortal) {
    const url = await resolveKey(k);
    if (url) imageUrlsPortal.push(url);
  }
  const portal: PortalDto = {
    layout: (s(raw, 'portal_layout') as PortalLoginLayout) ?? 'split-card',
    gradientFrom: (s(raw, 'portal_brand_gradient_from') as string) ?? '#2563eb',
    gradientTo: (s(raw, 'portal_brand_gradient_to') as string) ?? '#172554',
    imageKeys: imageKeysPortal,
    imageUrls: imageUrlsPortal,
    overlayText: (s(raw, 'portal_brand_overlay_text') as string) ?? '',
    showSignup: (s(raw, 'portal_show_signup') as boolean | null) ?? DEFAULT_PORTAL_FLAGS.showSignup,
  };

  return { themes, language, branding, login, portal, runtime: buildRuntime(raw) };
}

/** Resolve all runtime keys (stored value or code default, D8) for the UI. */
function buildRuntime(raw: RawSettings): RuntimeSettingsDto {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(RUNTIME_DEFAULTS) as RuntimeSettingKey[]) {
    out[key] = runtimeValue(raw as Record<string, unknown>, key);
  }
  return out as RuntimeSettingsDto;
}

export async function getSystemBranding(ctx: RequestContext): Promise<BrandingDto> {
  return (await getAllSystemSettings(ctx)).branding;
}

export async function getSystemLoginConfig(ctx: RequestContext): Promise<LoginDto> {
  return (await getAllSystemSettings(ctx)).login;
}

export async function getSystemPortalConfig(ctx: RequestContext): Promise<PortalDto> {
  return (await getAllSystemSettings(ctx)).portal;
}


export async function getSystemDefaultLocale(ctx: RequestContext): Promise<LocaleCode> {
  return (await getAllSystemSettings(ctx)).language.locale;
}

// ─── Auth + invalidation helpers ─────────────────────────────────────────────

async function requireSuperadmin(roles: string[]): Promise<void> {
  if (!(await enforce(roles, 'system_settings:*', 'admin'))) {
    throw new ForbiddenError('system_settings_admin_denied');
  }
}

async function invalidateCache(): Promise<void> {
  await redis.del(REDIS_CACHE_KEY).catch(() => null);
  await redis.publish(PUBSUB_CHANNEL_UPDATED, '{}').catch(() => null);
}

// ─── Write paths ─────────────────────────────────────────────────────────────

export async function putThemes(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: ThemesUpdateInput,
): Promise<ThemesDto> {
  await requireSuperadmin(roles);
  await ctx.prisma.$transaction(async (tx) => {
    const before = await findAllSettings(tx);
    await upsertSystemSetting(tx, 'theme_default', input.defaultId, userId);
    await upsertSystemSetting(tx, 'theme_mode', input.mode, userId);
    if (input.customColors) {
      await upsertSystemSetting(tx, 'theme_custom', input.customColors, userId);
    }
    await auditSettingChange(tx, {
      section: 'themes',
      userId,
      before: pickKeys(before, ['theme_default', 'theme_mode', 'theme_custom']),
      after: {
        theme_default: input.defaultId,
        theme_mode: input.mode,
        ...(input.customColors ? { theme_custom: input.customColors } : {}),
      },
    });
  });
  await invalidateCache();
  const all = await getAllSystemSettings(ctx);
  await redis.publish(PUBSUB_CHANNEL_THEME, JSON.stringify(all.themes)).catch(() => null);
  return all.themes;
}

export async function putLanguage(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: LanguageUpdateInput,
): Promise<LanguageDto> {
  await requireSuperadmin(roles);
  await ctx.prisma.$transaction(async (tx) => {
    const before = await findAllSettings(tx);
    await upsertSystemSetting(tx, 'default_locale', input.locale, userId);
    await auditSettingChange(tx, {
      section: 'language',
      userId,
      before: pickKeys(before, ['default_locale']),
      after: { default_locale: input.locale },
    });
  });
  // invalidateCache() clears `system:settings:v1`, the same snapshot
  // `i18n/request.ts` reads for the instance default locale + timezone, so the
  // new locale takes effect on the next request (no separate i18n key needed).
  await invalidateCache();
  return { locale: input.locale };
}

// Helper to coerce a nullable string/enum value into Prisma.InputJsonValue.
// Prisma.JsonNull stores JSON null in a non-nullable Json field.
// AI: any allowed because Prisma's InputJsonValue doesn't include JsonNull but the DB accepts it
function jsonOrNull(v: string | null): Prisma.InputJsonValue {
  return (v === null ? Prisma.JsonNull : v) as unknown as Prisma.InputJsonValue;
}

export async function putBranding(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: BrandingUpdateInput,
): Promise<BrandingDto> {
  await requireSuperadmin(roles);
  await ctx.prisma.$transaction(async (tx) => {
    const before = await findAllSettings(tx);
    await upsertSystemSetting(tx, 'branding_logo_h', jsonOrNull(input.logoHKey), userId);
    await upsertSystemSetting(tx, 'branding_logo_v', jsonOrNull(input.logoVKey), userId);
    await upsertSystemSetting(tx, 'branding_favicon', jsonOrNull(input.faviconKey), userId);
    await upsertSystemSetting(tx, 'branding_preset', jsonOrNull(input.presetId), userId);
    await upsertSystemSetting(tx, 'platform_name', input.platformName, userId);
    if (!input.faviconKey) {
      // AI: any allowed because Prisma's InputJsonValue doesn't include JsonNull but the DB accepts it
      await upsertSystemSetting(tx, 'branding_favicon_sizes', Prisma.JsonNull as unknown as Prisma.InputJsonValue, userId);
    }
    await auditSettingChange(tx, {
      section: 'branding',
      userId,
      before: pickKeys(before, [
        'branding_logo_h', 'branding_logo_v', 'branding_favicon',
        'branding_preset', 'platform_name', 'branding_favicon_sizes',
      ]),
      after: {
        branding_logo_h: input.logoHKey,
        branding_logo_v: input.logoVKey,
        branding_favicon: input.faviconKey,
        branding_preset: input.presetId,
        platform_name: input.platformName,
        ...(input.faviconKey ? {} : { branding_favicon_sizes: null }),
      },
    });
  });
  await invalidateCache();
  return getSystemBranding(ctx);
}

export async function putLogin(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: LoginUpdateInput,
): Promise<LoginDto> {
  await requireSuperadmin(roles);
  await ctx.prisma.$transaction(async (tx) => {
    const before = await findAllSettings(tx);
    await upsertSystemSetting(tx, 'login_layout', input.layout, userId);
    await upsertSystemSetting(tx, 'login_solid_color', input.solidColor, userId);
    await upsertSystemSetting(tx, 'login_overlay_text', input.overlayText, userId);
    await upsertSystemSetting(tx, 'login_images', input.imageKeys, userId);
    await upsertSystemSetting(tx, 'login_show_passkey', input.showPasskey, userId);
    await upsertSystemSetting(tx, 'login_show_forgot', input.showForgot, userId);
    await upsertSystemSetting(tx, 'login_show_remember', input.showRemember, userId);
    await upsertSystemSetting(tx, 'login_show_beneficiary', input.showBeneficiary, userId);
    await auditSettingChange(tx, {
      section: 'login',
      userId,
      before: pickKeys(before, [
        'login_layout', 'login_solid_color', 'login_overlay_text', 'login_images',
        'login_show_passkey', 'login_show_forgot', 'login_show_remember', 'login_show_beneficiary',
      ]),
      after: {
        login_layout: input.layout,
        login_solid_color: input.solidColor,
        login_overlay_text: input.overlayText,
        login_images: input.imageKeys,
        login_show_passkey: input.showPasskey,
        login_show_forgot: input.showForgot,
        login_show_remember: input.showRemember,
        login_show_beneficiary: input.showBeneficiary,
      },
    });
  });
  await invalidateCache();
  return getSystemLoginConfig(ctx);
}

export async function putPortal(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: PortalUpdateInput,
): Promise<PortalDto> {
  await requireSuperadmin(roles);
  await ctx.prisma.$transaction(async (tx) => {
    const before = await findAllSettings(tx);
    await upsertSystemSetting(tx, 'portal_layout', input.layout, userId);
    await upsertSystemSetting(tx, 'portal_brand_gradient_from', input.gradientFrom, userId);
    await upsertSystemSetting(tx, 'portal_brand_gradient_to', input.gradientTo, userId);
    await upsertSystemSetting(tx, 'portal_brand_image', input.imageKeys, userId);
    await upsertSystemSetting(tx, 'portal_brand_overlay_text', input.overlayText, userId);
    await upsertSystemSetting(tx, 'portal_show_signup', input.showSignup, userId);
    await auditSettingChange(tx, {
      section: 'portal',
      userId,
      before: pickKeys(before, [
        'portal_layout', 'portal_brand_gradient_from', 'portal_brand_gradient_to',
        'portal_brand_image', 'portal_brand_overlay_text', 'portal_show_signup',
      ]),
      after: {
        portal_layout: input.layout,
        portal_brand_gradient_from: input.gradientFrom,
        portal_brand_gradient_to: input.gradientTo,
        portal_brand_image: input.imageKeys,
        portal_brand_overlay_text: input.overlayText,
        portal_show_signup: input.showSignup,
      },
    });
  });
  await invalidateCache();
  return getSystemPortalConfig(ctx);
}

// ─── Runtime sections (waves A/B/C) ──────────────────────────────────────────
// Flat key→value sections (uploads, search, ux, performance, localization,
// access). Each Zod field name IS its `system_setting` key, so we upsert them
// directly — wrapped in `$transaction` + audited (D2/D7), then invalidated.
export async function putRuntimeSection<T extends Record<string, string | number | boolean>>(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  section: string,
  input: T,
): Promise<T> {
  await requireSuperadmin(roles);
  const keys = Object.keys(input) as SystemSettingKey[];
  await ctx.prisma.$transaction(async (tx) => {
    const before = await findAllSettings(tx);
    for (const key of keys) {
      await upsertSystemSetting(tx, key, input[key] as Prisma.InputJsonValue, userId);
    }
    await auditSettingChange(tx, {
      section,
      userId,
      before: pickKeys(before, keys),
      after: input,
    });
  });
  await invalidateCache();
  return input;
}

export async function setFaviconSizes(
  ctx: RequestContext,
  userId: string,
  sizes: Record<'512' | '192' | '180' | '32' | '16', string>,
): Promise<void> {
  await upsertSystemSetting(ctx.prisma, 'branding_favicon_sizes', sizes, userId);
  await invalidateCache();
}
