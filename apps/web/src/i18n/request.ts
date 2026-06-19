import { getRequestConfig } from 'next-intl/server';
import type { AbstractIntlMessages } from 'next-intl';
import { cookies, headers } from 'next/headers';
import { buildContext } from '@/server/http/context';
import { getRuntimeMessages } from '@/server/i18n/published-messages';
import { getRuntimeSettings } from '@/server/system-settings/runtime';

export const LOCALES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'es';

// The per-request locale: an explicit cookie wins, then the browser's
// Accept-Language, then `fallback` (the admin-configured instance default).
function resolveLocale(cookieLocale: string | undefined, acceptLanguage: string | undefined, fallback: Locale): Locale {
  if (cookieLocale && (LOCALES as readonly string[]).includes(cookieLocale)) {
    return cookieLocale as Locale;
  }
  if (acceptLanguage) {
    for (const part of acceptLanguage.split(',')) {
      const tag = part.trim().split(';')[0]?.trim().split('-')[0];
      if (tag && (LOCALES as readonly string[]).includes(tag)) return tag as Locale;
    }
  }
  return fallback;
}

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const headerStore = await headers();
  // Instance-wide localization settings (D3): the admin-configured default
  // locale + timezone, read from the shared `system:settings:v1` snapshot.
  // Fail-safe to code defaults if Redis/DB are unreachable.
  const rt = await getRuntimeSettings(buildContext({ ip: 'system' }));
  const configured = rt.get('default_locale', DEFAULT_LOCALE);
  const fallbackLocale = (LOCALES as readonly string[]).includes(configured)
    ? (configured as Locale)
    : DEFAULT_LOCALE;
  const locale = resolveLocale(
    cookieStore.get('ga10_locale')?.value,
    headerStore.get('accept-language') ?? undefined,
    fallbackLocale,
  );
  // Messages = DB published catalog merged over the static JSON fallback.
  return {
    locale,
    timeZone: rt.get('loc_timezone', 'UTC'),
    messages: (await getRuntimeMessages(locale)) as AbstractIntlMessages,
  };
});
