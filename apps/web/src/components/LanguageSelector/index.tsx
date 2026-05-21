'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { setLocaleCookie } from '@/lib/actions/locale';
import { setPreference } from '@/lib/api/user';

/* ── Language catalogue ─────────────────────────────────────────────────────── */

const LANGUAGES = [
  { code: 'es', label: 'Español', flag: '🇪🇸' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'fr', label: 'Français', flag: '🇫🇷' },
  { code: 'pt', label: 'Português', flag: '🇵🇹' },
  { code: 'de', label: 'Deutsch', flag: '🇩🇪' },
  { code: 'it', label: 'Italiano', flag: '🇮🇹' },
  { code: 'ar', label: 'العربية', flag: '🇸🇦' },
] as const;

type LangCode = (typeof LANGUAGES)[number]['code'];

/* ── Component ──────────────────────────────────────────────────────────────── */

/**
 * Renders a compact globe-icon dropdown that lets the user switch the UI
 * language. Works on both authenticated (dashboard) and unauthenticated
 * (login/portal) pages.
 *
 * On selection:
 *  1. Sets the `ga10_locale` cookie via a Server Action (always succeeds).
 *  2. Persists the preference to the DB via POST /api/user/preference
 *     (best-effort — fails silently on unauthenticated pages).
 *  3. Calls router.refresh() so the RSC tree re-renders with the new locale,
 *     including the <html lang> / <html dir> attributes set in layout.tsx.
 */
export function LanguageSelector() {
  const locale = useLocale() as LangCode;
  const t = useTranslations('navigation');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement>(null);

  /* Close on outside click */
  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [open]);

  /* Close on Escape */
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    if (open) document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  async function selectLocale(code: LangCode) {
    if (code === locale) { setOpen(false); return; }
    setOpen(false);

    startTransition(async () => {
      /* 1. Set cookie (required for SSR locale resolution) */
      await setLocaleCookie(code);

      /* 2. Best-effort DB persistence (fails silently on login pages) */
      try { await setPreference('language', code); } catch { /* unauthenticated — ignore */ }

      /* 3. Re-render server tree with new locale */
      router.refresh();
    });
  }

  const currentLabel = LANGUAGES.find((l) => l.code === locale)?.label ?? locale.toUpperCase();
  const currentFlag  = LANGUAGES.find((l) => l.code === locale)?.flag ?? '🌐';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        title={t('selectLanguage')}
        aria-label={t('selectLanguage')}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((o) => !o)}
        disabled={isPending}
        className={[
          'flex items-center gap-1.5 px-3 py-2 rounded-md text-sm transition-colors',
          'bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 text-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700',
          'shadow-sm dark:shadow-md',
          isPending ? 'opacity-50 cursor-not-allowed' : '',
        ].join(' ')}
      >
        <i className="pi pi-globe text-[15px] shrink-0" />
        <span className="text-base">{currentFlag}</span>
        <i className={`pi pi-chevron-down text-[10px] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={t('selectLanguage')}
          className={[
            'absolute right-0 top-full mt-1 z-50 min-w-[160px]',
            'bg-white border border-gray-200 rounded-lg shadow-lg py-1',
            'focus:outline-none',
          ].join(' ')}
        >
          {LANGUAGES.map(({ code, label, flag }) => {
            const active = code === locale;
            return (
              <li
                key={code}
                role="option"
                aria-selected={active}
                tabIndex={-1}
              >
                <button
                  type="button"
                  onClick={() => selectLocale(code)}
                  className={[
                    'w-full flex items-center gap-3 px-3 py-2 text-sm text-left transition-colors',
                    active
                      ? 'bg-blue-50 text-blue-700 font-medium'
                      : 'text-gray-700 hover:bg-gray-50',
                  ].join(' ')}
                >
                  {/* Flag + language name */}
                  <span
                    dir={code === 'ar' ? 'rtl' : 'ltr'}
                    lang={code}
                    className="flex items-center gap-2 flex-1"
                  >
                    <span className="text-base shrink-0">{flag}</span>
                    <span>{label}</span>
                  </span>

                  {/* Active checkmark */}
                  {active && (
                    <i className="pi pi-check ml-auto text-blue-600 text-[12px]" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
