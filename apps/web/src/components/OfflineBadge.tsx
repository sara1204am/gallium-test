'use client';

// UX-005 — OfflineBadge v2.
//
// Reads the unified `useConnectivity()` snapshot (syncStore + connectivityStore)
// instead of the legacy `useOfflineSync()` hook. Hidden when online with an
// empty outbox; otherwise a cloud/sync icon with the pending count and an
// accessible label.
import { useTranslations } from 'next-intl';
import { useConnectivity } from '@/hooks/useConnectivity';

export function OfflineBadge() {
  const { status, pendingCount } = useConnectivity();
  const t = useTranslations('offline');
  const offline = status === 'offline' || status === 'session_expired';

  if (!offline && pendingCount === 0) return null;

  const label = t('badgeLabel', { count: pendingCount });

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title={label}
        className={[
          'p-2 rounded-md transition-colors flex items-center gap-1',
          offline ? 'text-red-500 hover:bg-red-50' : 'text-amber-500 hover:bg-amber-50',
        ].join(' ')}
        aria-label={label}
      >
        <i className={`text-sm ${offline ? 'pi pi-cloud' : 'pi pi-sync'}`} aria-hidden="true" />
        {pendingCount > 0 && (
          <span
            className={[
              'text-[10px] font-bold leading-none px-1 py-0.5 rounded-full min-w-[16px] text-center text-white',
              offline ? 'bg-red-500' : 'bg-amber-500',
            ].join(' ')}
          >
            {pendingCount > 99 ? '99+' : pendingCount}
          </span>
        )}
      </button>
    </div>
  );
}
