'use client';

// Session-expired modal (Sync v2 / F4, AUTH-007).
//
// Surfaced when the silent-refresh interceptor (lib/auth/refresh-client.ts)
// gives up: it flips connectivity to `session_expired` and dispatches the
// `ga10:session_expired` event. This blocking dialog tells the user their
// session ended and offers a single action — re-login. Unlike a hard redirect,
// it keeps the current page mounted so any unsynced local work is preserved in
// the outbox until they sign back in.
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useConnectivity } from '@/hooks/useConnectivity';
import { SESSION_EXPIRED_EVENT } from '@/lib/auth/refresh-client';

export function SessionExpiredModal() {
  const t = useTranslations('auth.session');
  const { status } = useConnectivity();
  const [open, setOpen] = useState(false);

  // Open on the connectivity status OR the explicit event (covers callers that
  // throw before a store subscription has re-rendered this component).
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
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={t('expiredTitle')}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4"
    >
      <div className="w-full max-w-sm rounded-xl bg-[var(--color-surface,#fff)] p-5 shadow-xl">
        <h2 className="text-base font-semibold">{t('expiredTitle')}</h2>
        <p className="mt-2 text-sm text-[var(--color-text-muted,#475569)]">
          {t('expiredMessage')}
        </p>
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={() => {
              window.location.href = '/login';
            }}
            className="rounded-md bg-[var(--color-primary,#2563eb)] px-3 py-1.5 text-sm font-semibold text-white"
          >
            {t('loginAgain')}
          </button>
        </div>
      </div>
    </div>
  );
}
