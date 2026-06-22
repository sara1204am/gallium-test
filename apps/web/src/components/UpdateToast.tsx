'use client';

// PWA-003 — service-worker update prompt (REQ-PWA-4).
//
// Listens for the `@serwist/window` `waiting` event (a new SW version is
// installed and waiting to take over) and offers "Update now" / "Later".
// If the outbox has unsynced ops (or a flush is in flight), clicking update
// first surfaces a blocking confirmation so the user doesn't reload mid-sync.
//
// Implementation note: the F3 spec sketch imports `virtual:pwa-register/react`,
// a vite-plugin-pwa virtual module that does not exist in this @serwist/turbopack
// stack. We use the real Serwist window API (`useSerwist()` +
// `messageSkipWaiting()`) instead, which the `SerwistProvider` in `Providers`
// supplies.
import { useSerwist } from '@serwist/turbopack/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { useConnectivity } from '@/hooks/useConnectivity';

export function UpdateToast() {
  const t = useTranslations('pwa.updateToast');
  const { serwist } = useSerwist();
  const { pendingCount, status } = useConnectivity();
  const [needRefresh, setNeedRefresh] = useState(false);
  const [showBlock, setShowBlock] = useState(false);

  const isFlushing = status === 'syncing';

  useEffect(() => {
    if (!serwist) return;
    const onWaiting = () => setNeedRefresh(true);
    serwist.addEventListener('waiting', onWaiting);
    // Once the new SW takes control, reload to run the fresh assets.
    const onControlling = () => window.location.reload();
    serwist.addEventListener('controlling', onControlling);
    return () => {
      serwist.removeEventListener('waiting', onWaiting);
      serwist.removeEventListener('controlling', onControlling);
    };
  }, [serwist]);

  const applyUpdate = useCallback(() => {
    setShowBlock(false);
    // Tell the waiting SW to skipWaiting; the `controlling` listener reloads.
    serwist?.messageSkipWaiting();
  }, [serwist]);

  const onUpdateClick = useCallback(() => {
    if (pendingCount > 0 || isFlushing) {
      setShowBlock(true);
      return;
    }
    applyUpdate();
  }, [pendingCount, isFlushing, applyUpdate]);

  if (showBlock) {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={t('blockingTitle')}
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
      >
        <div className="w-full max-w-sm rounded-xl bg-[var(--color-surface,#fff)] p-5 shadow-xl">
          <h2 className="text-base font-semibold">{t('blockingTitle')}</h2>
          <p className="mt-2 text-sm text-[var(--color-text-muted,#475569)]">
            {t('blockingMessage', { count: pendingCount })}
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBlock(false)}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-[var(--color-text-muted,#475569)]"
            >
              {t('later')}
            </button>
            <button
              type="button"
              onClick={applyUpdate}
              className="rounded-md bg-[var(--color-danger,#dc2626)] px-3 py-1.5 text-sm font-semibold text-white"
            >
              {t('updateAnyway')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!needRefresh) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-sm items-center gap-3 rounded-xl border border-[var(--color-border,#e2e8f0)] bg-[var(--color-surface,#fff)] p-3 shadow-lg"
    >
      <i className="pi pi-refresh text-[var(--color-primary,#2563eb)]" aria-hidden="true" />
      <span className="flex-1 text-sm">{t('message')}</span>
      <button
        type="button"
        onClick={onUpdateClick}
        className="rounded-md bg-[var(--color-primary,#2563eb)] px-3 py-1.5 text-xs font-semibold text-white"
      >
        {t('updateNow')}
      </button>
      <button
        type="button"
        onClick={() => setNeedRefresh(false)}
        className="rounded-md px-3 py-1.5 text-xs font-medium text-[var(--color-text-muted,#475569)]"
      >
        {t('later')}
      </button>
    </div>
  );
}
