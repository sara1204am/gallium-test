'use client';

// SyncWorkerProvider — owns the sync worker lifecycle (SYN-004).
//
// Mounted once near the app root. It connects to the single SharedWorker
// engine (or the dedicated-Worker fallback) but only `start()`s the flush/pull
// loops once the session is authenticated — a logged-out visitor on /login
// gets the worker constructed but idle. On unmount / sign-out it stops the
// engine and unsubscribes.
//
// Engine events are forwarded to the syncStore in F2; until then this provider
// just establishes the connection and lifecycle. It deliberately does NOT
// create the Zustand store (owned by F2) — it forwards events through an
// optional `onEvent` prop so F2 can wire `syncStore.applyEvent`.
import * as Comlink from 'comlink';
import { useEffect } from 'react';
import { useSession } from '@/hooks/useSession';
import { getSyncClient } from '@/lib/sync/sync.client';
import type { SyncEvent } from '@/lib/sync/sync-engine.core';

export interface SyncWorkerProviderProps {
  children: React.ReactNode;
  /** Optional sink for engine events (F2 wires this to syncStore.applyEvent). */
  onEvent?: (event: SyncEvent) => void;
}

export function SyncWorkerProvider({ children, onEvent }: SyncWorkerProviderProps): React.ReactNode {
  const { status } = useSession();

  useEffect(() => {
    if (status !== 'authenticated') return;
    let cancelled = false;
    let unsub: (() => void) | null = null;
    const client = getSyncClient();

    void (async () => {
      // Subscribe before starting so the first flush/pull events aren't missed.
      const proxiedUnsub = await client.on(
        Comlink.proxy((event: SyncEvent) => {
          onEvent?.(event);
        }),
      );
      if (cancelled) {
        // Started subscribing then unmounted mid-await — clean up immediately.
        void proxiedUnsub();
        return;
      }
      unsub = () => void proxiedUnsub();
      await client.start();
    })();

    return () => {
      cancelled = true;
      if (unsub) unsub();
      void client.stop();
    };
  }, [status, onEvent]);

  return children;
}
