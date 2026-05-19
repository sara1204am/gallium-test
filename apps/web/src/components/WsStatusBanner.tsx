'use client';

import { useWebSocket, type WsStatus } from '@/hooks/useWebSocket';

function statusLabel(status: WsStatus): string {
  if (status === 'connecting') return 'Reconnecting…';
  if (status === 'disconnected') return 'Offline — live updates unavailable. Reconnecting…';
  return '';
}

export function WsStatusBanner() {
  const { status } = useWebSocket();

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
      <i className={status === 'connecting' ? 'pi pi-spin pi-spinner' : 'pi pi-exclamation-triangle'} />
      <span>{statusLabel(status)}</span>
    </div>
  );
}
