'use client';

import { useEffect, useState } from 'react';
import { startSyncEngine, stopSyncEngine, subscribeSyncPending, flushOfflineQueue } from '@/lib/sync/sync-engine';
import { enqueueOp } from '@/lib/db/offline-db';

export interface OfflineRequest {
  url: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
}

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

  async function queueRequest(req: OfflineRequest): Promise<void> {
    const csrfCookie = document.cookie
      .split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith('zn45_csrf='));
    const csrf = csrfCookie ? decodeURIComponent(csrfCookie.split('=')[1] ?? '') : '';

    await enqueueOp({
      url: req.url,
      method: req.method,
      body: req.body ? JSON.stringify(req.body) : '',
      headers: {
        'content-type': 'application/json',
        ...(csrf ? { 'x-csrf-token': csrf } : {}),
        ...req.headers,
      },
    });
    setPendingCount((n) => n + 1);
  }

  return {
    isOnline,
    pendingCount,
    queueRequest,
    flush: flushOfflineQueue,
  };
}
