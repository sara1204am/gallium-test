'use client';

import { useEffect, useState } from 'react';
import { startSyncEngine, stopSyncEngine, subscribeSyncPending, flushOfflineQueue } from '@/lib/sync/sync-engine';

/**
 * Legacy offline-sync hook. Exposes the pending count + online flag and drives
 * the main-thread sync engine lifecycle.
 *
 * UX-002: the dead `queueRequest` helper (a never-called HTTP-replay enqueue
 * over the old `enqueueOp` ops table) was removed. New code reads connectivity
 * via `useConnectivity()` and enqueues ops through the sync worker, not here.
 */
export function useOfflineSync() {
  const [pendingCount, setPendingCount] = useState(0);
  // Start `true` so SSR and the first client render agree. On the server
  // `navigator` exists (Node 22 global) but has no `onLine`, so reading it
  // during init yields `undefined` and desyncs hydration. Read it in the effect.
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    setIsOnline(navigator.onLine);
    startSyncEngine();
    const unsub = subscribeSyncPending(setPendingCount);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      stopSyncEngine();
      unsub();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return {
    isOnline,
    pendingCount,
    flush: flushOfflineQueue,
  };
}
