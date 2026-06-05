'use client';

// UX-005 — WS status banner.
//
// Owns the app's global WebSocket connection via `useWebSocket()`, which now
// publishes its status into `wsStore` (so the connectivity reconciler can
// classify a long WS drop as `unstable`). The banner itself renders off the
// store status. Shows a strip while connecting/disconnected, hides otherwise.
import { useTranslations } from 'next-intl';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useWsStore } from '@/store/wsStore';

export function WsStatusBanner() {
  // Keep one global socket alive; the hook publishes status to `wsStore`.
  useWebSocket();
  const status = useWsStore((s) => s.status);
  const t = useTranslations('offline');

  if (status === 'connected' || status === 'idle') return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-medium"
      style={{
        background: status === 'connecting' ? 'var(--color-primary)' : 'var(--color-danger)',
        color: '#fff',
      }}
    >
      <i className={status === 'connecting' ? 'pi pi-spin pi-spinner' : 'pi pi-exclamation-triangle'} aria-hidden="true" />
      <span>{status === 'connecting' ? t('ws.reconnecting') : t('ws.disconnected')}</span>
    </div>
  );
}
