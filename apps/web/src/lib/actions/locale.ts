'use server';

import { cookies } from 'next/headers';
import { LOCALES, DEFAULT_LOCALE, type Locale } from '@/i18n/request';

/**
 * Server Action — sets the ga10_locale cookie so next-intl picks up the new
 * locale on the next server render. Safe to call from both authenticated
 * (dashboard) and unauthenticated (login) pages.
 *
 * Cookie attributes:
 *  - path  = '/'      → applies to all routes
 *  - maxAge = 1 year  → survives browser restarts
 *  - sameSite = 'lax' → CSRF-safe, works with cross-site navigations
 *  - httpOnly = false  → intentionally readable from JS so client components
 *                        can reflect the current locale without a round-trip
 */
export async function setLocaleCookie(locale: string): Promise<void> {
  const safe: Locale = (LOCALES as readonly string[]).includes(locale)
    ? (locale as Locale)
    : DEFAULT_LOCALE;

  const store = await cookies();
  store.set('ga10_locale', safe, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365, // 1 year
    sameSite: 'lax',
    httpOnly: false,
  });
}
