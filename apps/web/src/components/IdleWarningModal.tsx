'use client';

// Inactivity countdown modal. Mounted by AppShell alongside the idle hook.
// Shows when the warning window opens, ticks down to 0, and offers two
// explicit actions: "Stay signed in" resets the timer; "Sign out now"
// forces an immediate logout.
//
// The modal is non-dismissible (closable=false, dismissableMask=false) on
// purpose: this is a security control, not a dismissable tooltip. The only
// exits are the two buttons.
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';

export interface IdleWarningModalProps {
  open: boolean;
  /** Total seconds the warning window lasts (drives the countdown). */
  warningSec: number;
  onStay: () => void;
  onSignOut: () => void;
}

export function IdleWarningModal({ open, warningSec, onStay, onSignOut }: IdleWarningModalProps) {
  const t = useTranslations('auth.idle');
  const [remaining, setRemaining] = useState(warningSec);

  useEffect(() => {
    if (!open) return;
    setRemaining(warningSec);
    const id = setInterval(() => {
      setRemaining((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [open, warningSec]);

  if (!open) return null;

  return (
    <AppDialog
      visible
      onHide={() => undefined}
      closable={false}
      dismissableMask={false}
      closeOnEscape={false}
      style={{ width: 380 }}
      header={t('warningTitle')}
    >
      <p className="text-sm text-[var(--color-text-muted,#475569)]">
        {t('warningBody', { seconds: remaining })}
      </p>
      <div
        className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-2,#e2e8f0)]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={warningSec}
        aria-valuenow={remaining}
      >
        <div
          className="h-full bg-[var(--color-primary,#2563eb)] transition-[width] duration-1000 ease-linear"
          style={{ width: `${warningSec === 0 ? 0 : (remaining / warningSec) * 100}%` }}
        />
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={onSignOut}
          className="rounded-md border border-[var(--color-border,#e2e8f0)] bg-transparent px-3 py-1.5 text-sm font-medium text-[var(--color-text-muted,#475569)] hover:bg-[var(--color-surface-2,#f1f5f9)]"
        >
          {t('signOutNow')}
        </button>
        <button
          type="button"
          onClick={onStay}
          className="rounded-md bg-[var(--color-primary,#2563eb)] px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90"
        >
          {t('stay')}
        </button>
      </div>
    </AppDialog>
  );
}
