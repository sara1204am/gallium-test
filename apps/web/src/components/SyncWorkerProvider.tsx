'use client';

// SyncWorkerProvider — owns the sync worker lifecycle (SYN-004).
//
// Mounted once near the app root. It connects to the single SharedWorker
// engine (or the dedicated-Worker fallback) but only `start()`s the flush/pull
// loops once the session is authenticated — a logged-out visitor on /login
// gets the worker constructed but idle. On unmount / sign-out it stops the
// engine and unsubscribes.
//
// Engine events are forwarded to the `syncStore` so the outbox counters
// (pendingCount/deadCount/…) the UI reads via `useConnectivity()` stay in
// lock-step with the engine. An optional `onEvent` prop can observe them too.
//
// It also performs the one-time client bootstrap that the rest of the offline
// stack depends on: starting the connectivity probe (so `connectivityStore`
// reflects offline/unstable) and installing the connectivity-aware
// `dataRepository` (so offline writes stage ops through `queueOp`).
import * as Comlink from 'comlink';
import { useEffect } from 'react';
import { useSession } from '@/hooks/useSession';
import { installConnectivityAwareRepository } from '@/lib/data/selector';
import { startConnectivityProbe, stopConnectivityProbe } from '@/lib/sync/connectivity';
import { getSyncClient } from '@/lib/sync/sync.client';
import type { SyncEvent } from '@/lib/sync/sync-engine.core';
import { useSyncStore } from '@/store/syncStore';

export interface SyncWorkerProviderProps {
  children: React.ReactNode;
  /** Optional extra sink for engine events (events always reach `syncStore`). */
  onEvent?: (event: SyncEvent) => void;
}

export function SyncWorkerProvider({ children, onEvent }: SyncWorkerProviderProps): React.ReactNode {
  const { status } = useSession();

  // One-time client bootstrap: connectivity detection + offline-aware repo.
  // Independent of auth so the banner/outbox work the moment the app loads.
  // We inject `queueOp` bound to THIS module's `getSyncClient()` so offline
  // writes stage through the SAME worker instance the provider drives — the
  // repository's default `lazyQueueOp` does a dynamic `import()` which the
  // bundler can resolve to a SEPARATE module instance (its own `_remote`),
  // spawning a second, unmanaged worker that never receives `start()`.
  useEffect(() => {
    installConnectivityAwareRepository({
      queueOp: (input) => getSyncClient().queueOp(input),
    });
    startConnectivityProbe();
    return () => stopConnectivityProbe();
  }, []);

  useEffect(() => {
    if (status !== 'authenticated') return;
    let cancelled = false;
    let unsub: (() => void) | null = null;
    const client = getSyncClient();

    void (async () => {
      // Subscribe before starting so the first flush/pull events aren't missed.
      const proxiedUnsub = await client.on(
        Comlink.proxy((event: SyncEvent) => {
          useSyncStore.getState().applyEvent(event);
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

    // Relay the window `online` event to the engine: the SharedWorker has no
    // `window`, so the main thread must nudge it to flush the outbox the moment
    // connectivity returns (REQ-SYNC — flush on reconnect) instead of waiting
    // for the next 30 s tick.
    const onOnline = () => void getSyncClient().flush();
    window.addEventListener('online', onOnline);

    return () => {
      cancelled = true;
      window.removeEventListener('online', onOnline);
      if (unsub) unsub();
      void client.stop();
    };
  }, [status, onEvent]);

  return children;
}
