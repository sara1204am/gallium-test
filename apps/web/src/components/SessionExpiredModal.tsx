'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useConnectivity } from '@/hooks/useConnectivity';
import { SESSION_EXPIRED_EVENT } from '@/lib/auth/session-expired';
import { AppDialog } from '@/components/ui/AppDialog';

export function SessionExpiredModal() {
  const t = useTranslations('auth.session');
  const { status } = useConnectivity();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (status === 'session_expired') setOpen(true);
  }, [status]);

  useEffect(() => {
    const onExpired = () => setOpen(true);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  if (!open) return null;

  return (
    <AppDialog
      visible
      onHide={() => undefined}
      closable={false}
      dismissableMask={false}
      closeOnEscape={false}
      style={{ width: 360 }}
      header={t('expiredTitle')}
    >
      <p className="text-sm text-[var(--color-text-muted,#475569)]">{t('expiredMessage')}</p>
      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={() => {
            // `reason=session_expired` lets the login form show a persistent
            // banner so the user knows why they landed there. The auto-redirect
            // from `redirectOnUnauthorized` also passes this param; this is the
            // manual-click path.
            window.location.href = '/login?reason=session_expired';
          }}
          className="rounded-md bg-[var(--color-primary,#2563eb)] px-3 py-1.5 text-sm font-semibold text-white"
        >
          {t('loginAgain')}
        </button>
      </div>
    </AppDialog>
  );
}
