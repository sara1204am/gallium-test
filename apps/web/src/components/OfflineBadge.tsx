'use client';

import { useOfflineSync } from '@/hooks/useOfflineSync';

export function OfflineBadge() {
  const { pendingCount, isOnline } = useOfflineSync();

  if (isOnline && pendingCount === 0) return null;

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title={
          !isOnline
            ? `Offline — ${pendingCount} operation${pendingCount !== 1 ? 's' : ''} queued`
            : `${pendingCount} operation${pendingCount !== 1 ? 's' : ''} syncing`
        }
        className={[
          'p-2 rounded-md transition-colors flex items-center gap-1',
          !isOnline
            ? 'text-red-500 hover:bg-red-50'
            : 'text-amber-500 hover:bg-amber-50',
        ].join(' ')}
        aria-label={`${pendingCount} pending offline operations`}
      >
        <i className={`text-sm ${!isOnline ? 'pi pi-wifi' : 'pi pi-sync'}`} />
        {pendingCount > 0 && (
          <span
            className={[
              'text-[10px] font-bold leading-none px-1 py-0.5 rounded-full min-w-[16px] text-center text-white',
              !isOnline ? 'bg-red-500' : 'bg-amber-500',
            ].join(' ')}
          >
            {pendingCount > 99 ? '99+' : pendingCount}
          </span>
        )}
      </button>
    </div>
  );
}
