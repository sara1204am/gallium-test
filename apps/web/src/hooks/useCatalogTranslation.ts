'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { aiCatalogTranslate, aiCatalogSuggest } from '@/lib/api/catalog-translation';

export const ALL_LOCALES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'] as const;
export type Locale = (typeof ALL_LOCALES)[number];

export const LOCALE_CONFIG: Record<Locale, { label: string; flag: string; dir: 'ltr' | 'rtl' }> = {
  es: { label: 'Español', flag: '🇪🇸', dir: 'ltr' },
  en: { label: 'English', flag: '🇬🇧', dir: 'ltr' },
  fr: { label: 'Français', flag: '🇫🇷', dir: 'ltr' },
  pt: { label: 'Português', flag: '🇵🇹', dir: 'ltr' },
  de: { label: 'Deutsch', flag: '🇩🇪', dir: 'ltr' },
  it: { label: 'Italiano', flag: '🇮🇹', dir: 'ltr' },
  ar: { label: 'العربية', flag: '🇸🇦', dir: 'rtl' },
};

export type TranslationStatus = 'ai' | 'manual' | 'pending' | 'missing';

export interface TranslationEntry {
  value: string;
  status: TranslationStatus;
}

export function useCatalogTranslation(opts: {
  field: 'name' | 'description' | 'label';
  context?: string;
  initialTranslations?: Record<string, string> | null;
  defaultSourceLang?: Locale;
}) {
  const [sourceLang, setSourceLang] = useState<Locale>(opts.defaultSourceLang ?? 'es');
  const [sourceText, setSourceText] = useState('');
  const [translations, setTranslations] = useState<Record<string, TranslationEntry>>(() => {
    const initial: Record<string, TranslationEntry> = {};
    if (opts.initialTranslations) {
      for (const locale of ALL_LOCALES) {
        const val = opts.initialTranslations[locale];
        if (val) {
          initial[locale] = { value: val, status: 'manual' };
        }
      }
    }
    return initial;
  });
  const [isTranslating, setIsTranslating] = useState(false);
  const [suggestions, setSuggestions] = useState<Record<string, string[]>>({});
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const skipNextRef = useRef(false);

  const getTargetLocales = useCallback(() => {
    return ALL_LOCALES.filter((l) => l !== sourceLang);
  }, [sourceLang]);

  const getTextInLocale = useCallback((locale: Locale): string => {
    if (locale === sourceLang) return sourceText;
    return translations[locale]?.value ?? '';
  }, [sourceLang, sourceText, translations]);

  const setTranslationManual = useCallback((locale: Locale, value: string) => {
    setTranslations((prev) => ({
      ...prev,
      [locale]: { value, status: 'manual' as TranslationStatus },
    }));
  }, []);

  const autoTranslate = useCallback(async (text: string, lang: Locale) => {
    if (!text.trim()) return;
    setIsTranslating(true);
    const targetLocales = ALL_LOCALES.filter((l) => l !== lang);

    setTranslations((prev) => {
      const next = { ...prev };
      for (const l of targetLocales) {
        if (!next[l] || next[l].status === 'missing') {
          next[l] = { value: '', status: 'pending' };
        }
      }
      return next;
    });

    try {
      const result = await aiCatalogTranslate({
        text: text.trim(),
        sourceLang: lang,
        targetLocales: targetLocales as unknown as string[],
        field: opts.field,
        context: opts.context,
      });

      setTranslations((prev) => {
        const next = { ...prev };
        for (const [l, val] of Object.entries(result)) {
          if (!next[l] || next[l].status !== 'manual') {
            next[l] = { value: val as string, status: 'ai' };
          }
        }
        return next;
      });
    } catch {
      setTranslations((prev) => {
        const next = { ...prev };
        for (const l of targetLocales) {
          if (next[l]?.status === 'pending') {
            next[l] = { value: '', status: 'missing' };
          }
        }
        return next;
      });
    } finally {
      setIsTranslating(false);
    }
  }, [opts.field, opts.context]);

  const handleSourceChange = useCallback((text: string, lang: Locale) => {
    setSourceText(text);
    setSourceLang(lang);

    if (skipNextRef.current) {
      skipNextRef.current = false;
      return;
    }

    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (text.trim().length >= 2) {
      debounceRef.current = setTimeout(() => {
        autoTranslate(text, lang);
      }, 800);
    }
  }, [autoTranslate]);

  const reTranslate = useCallback(() => {
    if (sourceText.trim()) {
      autoTranslate(sourceText, sourceLang);
    }
  }, [sourceText, sourceLang, autoTranslate]);

  const loadSuggestions = useCallback(async (locale: Locale) => {
    try {
      const currentText = locale === sourceLang ? sourceText : translations[locale]?.value;
      const result = await aiCatalogSuggest({
        field: opts.field,
        lang: locale,
        currentText: currentText || undefined,
        context: opts.context,
        count: 3,
      });
      setSuggestions((prev) => ({ ...prev, [locale]: result }));
    } catch {
      setSuggestions((prev) => ({ ...prev, [locale]: [] }));
    }
  }, [opts.field, opts.context, sourceText, translations, sourceLang]);

  const clearSuggestions = useCallback((locale: Locale) => {
    setSuggestions((prev) => {
      const next = { ...prev };
      delete next[locale];
      return next;
    });
  }, []);

  const getAllTranslations = useCallback((): Record<string, string> => {
    const result: Record<string, string> = {};
    if (sourceText.trim()) {
      result[sourceLang] = sourceText;
    }
    for (const [locale, entry] of Object.entries(translations)) {
      if (entry.value) result[locale] = entry.value;
    }
    return result;
  }, [sourceLang, sourceText, translations]);

  const getTranslationsForApi = useCallback((): Record<string, string> | undefined => {
    const all = getAllTranslations();
    return Object.keys(all).length > 0 ? all : undefined;
  }, [getAllTranslations]);

  const hasManualEdits = useCallback((): boolean => {
    return Object.values(translations).some((e) => e.status === 'manual');
  }, [translations]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  return {
    sourceLang,
    sourceText,
    translations,
    isTranslating,
    suggestions,
    ALL_LOCALES,
    getTargetLocales,
    getTextInLocale,
    setTranslationManual,
    handleSourceChange,
    reTranslate,
    loadSuggestions,
    clearSuggestions,
    getAllTranslations,
    getTranslationsForApi,
    hasManualEdits,
    setSourceText,
  };
}
