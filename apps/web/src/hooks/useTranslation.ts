'use client';

import { useEffect, useState } from 'react';

type TranslationMap = Record<string, string>;

const cache = new Map<string, TranslationMap>();

async function fetchMap(module: string, lang: string): Promise<TranslationMap> {
  const cacheKey = `${module}:${lang}`;
  // biome-ignore lint/style/noNonNullAssertion: cache.has() guard ensures .get() returns a value
  if (cache.has(cacheKey)) return cache.get(cacheKey)!;

  try {
    const res = await fetch(`/api/i18n?module=${encodeURIComponent(module)}&lang=${encodeURIComponent(lang)}`, {
      credentials: 'include',
    });
    if (!res.ok) throw new Error('i18n fetch failed');
    const data = (await res.json()) as TranslationMap;
    cache.set(cacheKey, data);
    return data;
  } catch {
    // Fall back to static JSON bundle in /public/locales/{lang}/{module}.json
    try {
      const fallback = await fetch(`/locales/${lang}/${module}.json`);
      if (!fallback.ok) throw new Error('fallback not found');
      const data = (await fallback.json()) as TranslationMap;
      cache.set(cacheKey, data);
      return data;
    } catch {
      return {};
    }
  }
}

export function useTranslation(module: string, lang = 'en') {
  const [map, setMap] = useState<TranslationMap>({});

  useEffect(() => {
    let cancelled = false;
    fetchMap(module, lang).then((m) => { if (!cancelled) setMap(m); });
    return () => { cancelled = true; };
  }, [module, lang]);

  function t(key: string, fallback?: string): string {
    return map[key] ?? fallback ?? key;
  }

  return { t, map };
}
