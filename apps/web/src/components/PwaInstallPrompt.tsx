'use client';

// PWA-004 — in-app install affordance.
//
// On Chromium/Android (where `beforeinstallprompt` fired) it shows an Install
// button that triggers the captured native prompt. On iOS Safari (no native
// prompt) it shows "Add to Home Screen" instructions instead. Either card can
// be dismissed for the rest of the session.
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { usePwaInstall } from '@/hooks/usePwaInstall';

export function PwaInstallPrompt() {
  const t = useTranslations('pwa.install');
  const { canInstall, iosVisible, install } = usePwaInstall();
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || (!canInstall && !iosVisible)) return null;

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
          <div className="mt-3 flex gap-2">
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
              onClick={() => setDismissed(true)}
              className="rounded-md px-3 py-1.5 text-xs font-medium text-[var(--color-text-muted,#475569)]"
            >
              {t('dismiss')}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
