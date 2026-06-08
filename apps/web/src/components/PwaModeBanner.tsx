'use client';

// PWA-004 — one-time standalone-mode notice (REQ-PWA-5).
//
// The first time the app runs in `display-mode: standalone` (i.e. launched from
// the home screen / installed PWA), explain what works offline and what still
// needs a connection. Dismissal persists in localStorage so it never shows
// again on this device.
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

const DISMISS_KEY = 'ga10_pwa_banner_dismissed';

export function PwaModeBanner() {
  const t = useTranslations('pwa.modeBanner');
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      // Private mode / blocked storage — treat as not dismissed.
    }
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone && !dismissed) setVisible(true);
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore — the banner just reappears next launch if storage is blocked.
    }
    setVisible(false);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 top-4 z-50 mx-auto max-w-md rounded-xl border border-[var(--color-border,#e2e8f0)] bg-[var(--color-surface,#fff)] p-4 shadow-lg"
    >
      <div className="flex items-start gap-3">
        <i className="pi pi-mobile mt-0.5 text-lg text-[var(--color-primary,#2563eb)]" aria-hidden="true" />
        <div className="flex-1">
          <h3 className="text-sm font-semibold">{t('title')}</h3>
          <p className="mt-1 text-xs text-[var(--color-text-muted,#475569)]">{t('description')}</p>
          <div className="mt-3">
            <button
              type="button"
              onClick={dismiss}
              className="rounded-md bg-[var(--color-primary,#2563eb)] px-3 py-1.5 text-xs font-semibold text-white"
            >
              {t('dismiss')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
