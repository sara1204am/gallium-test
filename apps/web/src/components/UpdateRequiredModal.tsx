'use client';

// ROLLOUT-002 — blocking force-update modal (REQ F9).
//
// After the Sync v2 cutover (`SYNC_VERSION_CUTOFF`), a legacy v1 client that
// pushes/pulls gets a 503 `sync_v1_deprecated` from the server. The client
// transport posts `sync_v1_blocked` to the service worker, which fans out a
// `show_update_required` message to every open tab (sw.ts). This component
// listens for that message and renders a NON-dismissable modal with a 30 s
// countdown; when the countdown hits 0 (or the user clicks "Update now"), it
// tells the waiting SW to take over and reloads onto the fresh v2 bundle.
//
// Unlike <UpdateToast /> (cooperative, dismissable), this is a hard cut: the
// app no longer talks to the server, so there is no "Later". The only escape
// is to update. Mounted globally in Providers.
//
// Implementation note: the spec sketch uses raw `navigator.serviceWorker.ready`
// + `reg.waiting.postMessage({type:'SKIP_WAITING'})`. This stack drives the SW
// lifecycle through `@serwist/window` (the same as <UpdateToast />), so we use
// `useSerwist().messageSkipWaiting()` and reload on the `controlling` event,
// with a timeout fallback in case no waiting worker is present.
import { useSerwist } from '@serwist/next/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';

const COUNTDOWN_SECONDS = 30;
/** Fallback reload delay if the SW `controlling` event never fires. */
const RELOAD_FALLBACK_MS = 3000;

export function UpdateRequiredModal() {
  const t = useTranslations('pwa.updateRequired');
  const { serwist } = useSerwist();
  const [open, setOpen] = useState(false);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const [updating, setUpdating] = useState(false);

  const doUpdate = useCallback(() => {
    setUpdating(true);
    // Ask the waiting SW to skipWaiting; the `controlling` listener reloads.
    serwist?.messageSkipWaiting();
    // Fallback: if there is no waiting worker (or `controlling` never fires),
    // reload anyway so the user is not stuck on the dead v1 bundle.
    setTimeout(() => window.location.reload(), RELOAD_FALLBACK_MS);
  }, [serwist]);

  // Listen for the SW's `show_update_required` broadcast.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) return;
    const handler = (event: MessageEvent) => {
      const data = event.data as { type?: string } | null;
      if (data?.type === 'show_update_required') setOpen(true);
    };
    navigator.serviceWorker.addEventListener('message', handler);
    return () => navigator.serviceWorker.removeEventListener('message', handler);
  }, []);

  // Reload as soon as the new SW takes control.
  useEffect(() => {
    if (!serwist) return;
    const onControlling = () => window.location.reload();
    serwist.addEventListener('controlling', onControlling);
    return () => serwist.removeEventListener('controlling', onControlling);
  }, [serwist]);

  // Tick the countdown while the modal is open.
  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setCountdown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [open]);

  // Auto-update when the countdown reaches 0.
  useEffect(() => {
    if (open && countdown <= 0 && !updating) doUpdate();
  }, [open, countdown, updating, doUpdate]);

  if (!open) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={t('title')}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-sm rounded-xl bg-[var(--color-surface,#fff)] p-5 shadow-xl">
        <div className="flex items-center gap-2">
          <i
            className="pi pi-exclamation-triangle text-[var(--color-warning,#d97706)]"
            aria-hidden="true"
          />
          <h2 className="text-base font-semibold">{t('title')}</h2>
        </div>
        <p className="mt-2 text-sm text-[var(--color-text-muted,#475569)]">{t('message')}</p>
        <p className="mt-2 text-sm font-medium" aria-live="polite">
          {t('countdown', { seconds: countdown })}
        </p>
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={doUpdate}
            disabled={updating}
            className="rounded-md bg-[var(--color-primary,#2563eb)] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {t('updateNow')}
          </button>
        </div>
      </div>
    </div>
  );
}
