'use client';

// Keeps a copy of the published translation catalog for the active locale in
// the browser (IndexedDB via Dexie), stamped with the published version number.
//
// The DB is the source of truth (SSR already renders from it via
// `i18n/request.ts`); this cache is the client-side copy the user asked for —
// it serves offline/PWA rendering and avoids re-downloading the catalog when
// the version hasn't changed. It refreshes on mount / locale change: a cheap
// version check first, then the full catalog only if the version moved.
import { useEffect } from 'react';
import { useLocale } from 'next-intl';
import { getPublishedVersion, getI18nCatalog } from '@/lib/api/translations';
import { getCachedCatalog, putCachedCatalog } from '@/lib/db/offline-db';

const STAMP_KEY = 'ga10_i18n_ver';

function readStamp(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(STAMP_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

function writeStamp(lang: string, version: number): void {
  try {
    const s = readStamp();
    s[lang] = version;
    localStorage.setItem(STAMP_KEY, JSON.stringify(s));
  } catch {
    // localStorage unavailable — non-fatal
  }
}

export function I18nCatalogCache() {
  const locale = useLocale();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { version } = await getPublishedVersion();
        if (cancelled) return;
        // Up to date already? (stamp + Dexie both at this version)
        if (readStamp()[locale] === version) {
          const cached = await getCachedCatalog(locale);
          if (cached?.version === version) return;
        }
        const catalog = await getI18nCatalog(locale);
        if (cancelled) return;
        await putCachedCatalog({
          lang: locale,
          version: catalog.version,
          messages: catalog.messages,
          updatedAt: Date.now(),
        });
        writeStamp(locale, catalog.version);
      } catch {
        // offline / transient — keep whatever is cached
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [locale]);

  return null;
}
