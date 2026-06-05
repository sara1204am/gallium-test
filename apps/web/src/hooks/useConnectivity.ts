'use client';

// UX-001 — the single connectivity hook the whole UI consumes.
//
// Replaces the legacy `useOnline()` / `useOnlineStatus()` hooks (UX-002). It is
// a thin selector over `connectivityStore` (status) and `syncStore` (outbox
// counters), so any component re-renders within a tick of a worker event
// (status / pending_count) writing to those stores.
import { useShallow } from 'zustand/react/shallow';
import {
  type ConnectivityStatus,
  type ConnectivityTransition,
  useConnectivityStore,
} from '@/store/connectivityStore';
import { useSyncStore } from '@/store/syncStore';

export interface ConnectivitySnapshot {
  status: ConnectivityStatus;
  lastTransition: ConnectivityTransition | null;
  pendingCount: number;
  deadCount: number;
  lastSyncAt: number | null;
  lastError: string | null;
  /**
   * Convenience boolean for the common "is the network usable" check that the
   * old `useOnline()` returned. True for every status except a hard `offline`
   * (or an expired session, where writes will be rejected anyway).
   */
  isOnline: boolean;
}

export function useConnectivity(): ConnectivitySnapshot {
  const { status, lastTransition } = useConnectivityStore(
    useShallow((s) => ({ status: s.status, lastTransition: s.lastTransition })),
  );
  const { pendingCount, deadCount, lastSyncAt, lastError } = useSyncStore(
    useShallow((s) => ({
      pendingCount: s.pendingCount,
      deadCount: s.deadCount,
      lastSyncAt: s.lastSyncAt,
      lastError: s.lastError,
    })),
  );

  return {
    status,
    lastTransition,
    pendingCount,
    deadCount,
    lastSyncAt,
    lastError,
    isOnline: status !== 'offline' && status !== 'session_expired',
  };
}
