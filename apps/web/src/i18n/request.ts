import { getRequestConfig } from 'next-intl/server';
import type { AbstractIntlMessages } from 'next-intl';
import { cookies, headers } from 'next/headers';
import { getRuntimeMessages } from '@/server/i18n/published-messages';

export const LOCALES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'es';

function resolveLocale(cookieLocale?: string, acceptLanguage?: string): Locale {
  if (cookieLocale && (LOCALES as readonly string[]).includes(cookieLocale)) {
    return cookieLocale as Locale;
  }
  if (acceptLanguage) {
    for (const part of acceptLanguage.split(',')) {
      const tag = part.trim().split(';')[0]?.trim().split('-')[0];
      if (tag && (LOCALES as readonly string[]).includes(tag)) return tag as Locale;
    }
  }
  return DEFAULT_LOCALE;
}

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const headerStore = await headers();
  const locale = resolveLocale(
    cookieStore.get('ga10_locale')?.value,
    headerStore.get('accept-language') ?? undefined,
  );
  // Messages = DB published catalog merged over the static JSON fallback.
  return {
    locale,
    timeZone: 'UTC',
    messages: (await getRuntimeMessages(locale)) as AbstractIntlMessages,
  };
});
