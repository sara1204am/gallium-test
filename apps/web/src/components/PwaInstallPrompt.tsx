'use client';

// PWA-004 — in-app install affordance.
//
// On Chromium/Android (where `beforeinstallprompt` fired) it shows an Install
// button that triggers the captured native prompt. On iOS Safari (no native
// prompt) it shows "Add to Home Screen" instructions instead. Either card can
// be dismissed with a persistent snooze: 1 day, 7 days, or never.
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { usePwaInstall } from '@/hooks/usePwaInstall';

const SNOOZE_KEY = 'ga10_pwa_install_snooze';

function isSnoozed(): boolean {
  if (typeof window === 'undefined') return false;
  const val = localStorage.getItem(SNOOZE_KEY);
  if (!val) return false;
  if (val === 'never') return true;
  return Date.now() < Date.parse(val);
}

function snooze(duration: 'day' | 'week' | 'never') {
  if (duration === 'never') {
    localStorage.setItem(SNOOZE_KEY, 'never');
  } else {
    const ms = duration === 'day' ? 86_400_000 : 7 * 86_400_000;
    localStorage.setItem(SNOOZE_KEY, new Date(Date.now() + ms).toISOString());
  }
}

export function PwaInstallPrompt() {
  const t = useTranslations('pwa.install');
  const { canInstall, iosVisible, install } = usePwaInstall();
  const [dismissed, setDismissed] = useState(isSnoozed);
  const [showSnooze, setShowSnooze] = useState(false);

  if (dismissed || (!canInstall && !iosVisible)) return null;

  function handleSnooze(duration: 'day' | 'week' | 'never') {
    snooze(duration);
    setDismissed(true);
  }

  return (
    <section
      aria-label={t('title')}
      className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-sm rounded-xl border border-[var(--color-border,#e2e8f0)] bg-[var(--color-surface,#fff)] p-4 shadow-lg"
    >
      <div className="flex items-start gap-3">
        <i className="pi pi-download mt-0.5 text-lg text-[var(--color-primary,#2563eb)]" aria-hidden="true" />
        <div className="flex-1">
          <h3 className="text-sm font-semibold">{canInstall ? t('title') : t('iosTitle')}</h3>
          <p className="mt-1 text-xs text-[var(--color-text-muted,#475569)]">
            {canInstall ? t('description') : t('iosInstructions')}
          </p>
          {showSnooze ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-[var(--color-text-muted,#475569)]">{t('rememberLabel')}</span>
              {(['day', 'week', 'never'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleSnooze(d)}
                  className="rounded-md px-2.5 py-1 text-xs font-medium text-[var(--color-text-muted,#475569)] hover:bg-[var(--color-surface-hover,#f1f5f9)]"
                >
                  {t(d === 'day' ? 'remember.tomorrow' : d === 'week' ? 'remember.nextWeek' : 'remember.never')}
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {canInstall && (
                <button
                  type="button"
                  onClick={() => void install()}
                  className="rounded-md bg-[var(--color-primary,#2563eb)] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {t('installButton')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSnooze(true)}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-[var(--color-text-muted,#475569)]"
              >
                {t('dismiss')}
              </button>
              <button
                type="button"
                onClick={() => handleSnooze('never')}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-[var(--color-text-muted,#475569)]"
              >
                {t('neverShow')}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
