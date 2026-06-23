'use client';

import { useSerwist } from '@serwist/turbopack/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { AppDialog } from '@/components/ui/AppDialog';

const COUNTDOWN_SECONDS = 30;
const RELOAD_FALLBACK_MS = 3000;

export function UpdateRequiredModal() {
  const t = useTranslations('pwa.updateRequired');
  const { serwist } = useSerwist();
  const [open, setOpen] = useState(false);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const [updating, setUpdating] = useState(false);

  const doUpdate = useCallback(() => {
    setUpdating(true);
    serwist?.messageSkipWaiting();
    setTimeout(() => window.location.reload(), RELOAD_FALLBACK_MS);
  }, [serwist]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) return;
    const handler = (event: MessageEvent) => {
      const data = event.data as { type?: string } | null;
      if (data?.type === 'show_update_required') setOpen(true);
    };
    navigator.serviceWorker.addEventListener('message', handler);
    return () => navigator.serviceWorker.removeEventListener('message', handler);
  }, []);

  useEffect(() => {
    if (!serwist) return;
    const onControlling = () => window.location.reload();
    serwist.addEventListener('controlling', onControlling);
    return () => serwist.removeEventListener('controlling', onControlling);
  }, [serwist]);

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setCountdown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (open && countdown <= 0 && !updating) doUpdate();
  }, [open, countdown, updating, doUpdate]);

  if (!open) return null;

  return (
    <AppDialog
      visible
      onHide={() => undefined}
      closable={false}
      dismissableMask={false}
      closeOnEscape={false}
      style={{ width: 360 }}
      header={
        <span className="flex items-center gap-2">
          <i className="pi pi-exclamation-triangle text-[var(--color-warning,#d97706)]" aria-hidden="true" />
          <span>{t('title')}</span>
        </span>
      }
    >
      <p className="text-sm text-[var(--color-text-muted,#475569)]">{t('message')}</p>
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
    </AppDialog>
  );
}
