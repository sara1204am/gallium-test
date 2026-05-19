'use client';

import { useEffect, useState } from 'react';

type StringMap = Record<string, string>;

// Merged result cache: {namespace}:{lang} → { static ∪ dbOverrides }
const mergedCache = new Map<string, StringMap>();

function getDocLang(): string {
  if (typeof document === 'undefined') return 'en';
  return document.documentElement.lang || 'en';
}

async function loadStatic(namespace: string, lang: string): Promise<StringMap> {
  try {
    const res = await fetch(`/locales/${lang}/${namespace}.json`);
    if (!res.ok) return {};
    return (await res.json()) as StringMap;
  } catch {
    return {};
  }
}

async function loadDbOverrides(namespace: string, lang: string): Promise<StringMap> {
  try {
    const res = await fetch(
      `/api/i18n?module=${encodeURIComponent(namespace)}&lang=${encodeURIComponent(lang)}`,
      { credentials: 'include' },
    );
    if (!res.ok) return {};
    return (await res.json()) as StringMap;
  } catch {
    return {};
  }
}

async function resolve(namespace: string, lang: string): Promise<StringMap> {
  const cacheKey = `${namespace}:${lang}`;
  if (mergedCache.has(cacheKey)) return mergedCache.get(cacheKey) as StringMap;

  const [staticMap, dbMap] = await Promise.all([
    loadStatic(namespace, lang),
    loadDbOverrides(namespace, lang),
  ]);
  // DB overrides win over static bundle
  const merged = { ...staticMap, ...dbMap };
  mergedCache.set(cacheKey, merged);
  return merged;
}

export function useDynamicTranslation(namespace: string) {
  const [map, setMap] = useState<StringMap>({});

  useEffect(() => {
    let cancelled = false;
    const lang = getDocLang();
    resolve(namespace, lang).then((m) => {
      if (!cancelled) setMap(m);
    });
    return () => {
      cancelled = true;
    };
  }, [namespace]);

  function t(key: string, fallback?: string): string {
    return map[key] ?? fallback ?? key;
  }

  return { t };
}
