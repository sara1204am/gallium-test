'use client';

// UX-003 — global connectivity banner.
//
// Mounted once in `AppShell`. Renders nothing while fully online with an empty
// outbox; otherwise shows a translated, `aria-live` status strip whose colour
// reflects severity. A non-zero dead-op count links to /sync/conflicts.
import { useTranslations } from 'next-intl';
import { useConnectivity } from '@/hooks/useConnectivity';
import type { ConnectivityStatus } from '@/store/connectivityStore';

type Variant = 'info' | 'warn' | 'error';

function variantFor(status: ConnectivityStatus): Variant {
  switch (status) {
    case 'offline':
    case 'session_expired':
    case 'error':
      return 'error';
    case 'unstable':
      return 'warn';
    default:
      return 'info';
  }
}

const VARIANT_STYLES: Record<Variant, { background: string; color: string }> = {
  info: { background: 'var(--color-primary)', color: '#fff' },
  warn: { background: 'var(--color-warning, #d97706)', color: '#fff' },
  error: { background: 'var(--color-danger, #dc2626)', color: '#fff' },
};

const VARIANT_ICON: Record<Variant, string> = {
  info: 'pi pi-sync',
  warn: 'pi pi-exclamation-triangle',
  error: 'pi pi-wifi',
};

export function ConnectivityBanner() {
  const { status, pendingCount, deadCount } = useConnectivity();
  const t = useTranslations('offline');

  // Online + nothing queued → no banner at all (status quo when healthy).
  const visible = status !== 'online' || pendingCount > 0;
  if (!visible) return null;

  // When online but with pending ops, present it as a "syncing" strip.
  const effectiveStatus: ConnectivityStatus = status === 'online' ? 'syncing' : status;
  const variant = variantFor(effectiveStatus);
  const style = VARIANT_STYLES[variant];

  return (
    <div
      role="status"
      aria-live="polite"
      data-variant={variant}
      className="flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-medium"
      style={style}
    >
      <i className={VARIANT_ICON[variant]} aria-hidden="true" />
      <span>{t(`${effectiveStatus}.title`)}</span>
      {pendingCount > 0 && <span>({t('pending', { count: pendingCount })})</span>}
      {deadCount > 0 && (
        <a
          href="/sync/conflicts"
          className="underline"
          style={{ color: style.color }}
        >
          {t('deadCount', { count: deadCount })} — {t('viewConflicts')}
        </a>
      )}
    </div>
  );
}
