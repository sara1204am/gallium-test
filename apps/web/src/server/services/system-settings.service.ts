import type { Prisma } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { findAllSettings } from '../repositories/system-setting.repository';
import { storage } from '../storage';
import { redis } from '../redis';
import {
  DEFAULT_CONSENT_STYLE,
  DEFAULT_THEME_CUSTOM,
  REDIS_CACHE_KEY,
  REDIS_CACHE_TTL_SECONDS,
  type LocaleCode,
  type LoginLayout,
  type BrandingPreset,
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
}
export interface LoginDto {
  layout: LoginLayout;
  solidColor: string;
  overlayText: string;
  imageUrls: string[];
}
export interface ConsentStyleDto {
  cardBg: string; cardFg: string; accentColor: string; borderColor: string;
  fontFamily: string; showLogo: boolean; bannerUrl: string | null;
}
export interface AllSettingsDto {
  themes: ThemesDto;
  language: LanguageDto;
  branding: BrandingDto;
  login: LoginDto;
  consent: ConsentStyleDto;
}

// ─── Internal cache ──────────────────────────────────────────────────────────

type RawSettings = Partial<Record<SystemSettingKey, Prisma.JsonValue>>;

async function loadRaw(ctx: RequestContext): Promise<RawSettings> {
  const cached = await redis.get(REDIS_CACHE_KEY).catch(() => null);
  if (cached) {
    try { return JSON.parse(cached) as RawSettings; } catch { /* fall through */ }
  }
  const raw = await findAllSettings(ctx.prisma);
  await redis.set(REDIS_CACHE_KEY, JSON.stringify(raw), 'EX', REDIS_CACHE_TTL_SECONDS).catch(() => null);
  return raw;
}

function s(raw: RawSettings, key: SystemSettingKey): unknown {
  return raw[key] ?? null;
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
  };

  const cs = (s(raw, 'consent_style') as Record<string, unknown>) ?? { ...DEFAULT_CONSENT_STYLE };
  const bannerKey = (cs.bannerUrl as string | null) ?? null;
  const consent: ConsentStyleDto = {
    cardBg: String(cs.cardBg ?? DEFAULT_CONSENT_STYLE.cardBg),
    cardFg: String(cs.cardFg ?? DEFAULT_CONSENT_STYLE.cardFg),
    accentColor: String(cs.accentColor ?? DEFAULT_CONSENT_STYLE.accentColor),
    borderColor: String(cs.borderColor ?? DEFAULT_CONSENT_STYLE.borderColor),
    fontFamily: String(cs.fontFamily ?? DEFAULT_CONSENT_STYLE.fontFamily),
    showLogo: Boolean(cs.showLogo ?? DEFAULT_CONSENT_STYLE.showLogo),
    bannerUrl: await resolveKey(bannerKey),
  };

  return { themes, language, branding, login, consent };
}

export async function getSystemBranding(ctx: RequestContext): Promise<BrandingDto> {
  return (await getAllSystemSettings(ctx)).branding;
}

export async function getSystemLoginConfig(ctx: RequestContext): Promise<LoginDto> {
  return (await getAllSystemSettings(ctx)).login;
}

export async function getSystemConsentStyle(ctx: RequestContext): Promise<ConsentStyleDto> {
  return (await getAllSystemSettings(ctx)).consent;
}

export async function getSystemDefaultLocale(ctx: RequestContext): Promise<LocaleCode> {
  return (await getAllSystemSettings(ctx)).language.locale;
}
