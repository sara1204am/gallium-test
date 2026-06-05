'use client';

// UX-001 — sync store.
//
// Mirrors the sync engine's outbox state on the main thread. The worker fans
// every `SyncEvent` out over each tab's Comlink port; `SyncWorkerProvider`
// (F1) subscribes and calls `applyEvent` so this store stays in lock-step with
// the engine. Components read it via `useConnectivity()` / `<OfflineBadge />`.
import { create } from 'zustand';
import type { SyncEvent } from '@/lib/sync/sync-engine.core';

export interface SyncState {
  /** Ops queued locally but not yet acknowledged by the server. */
  pendingCount: number;
  /** Ops that exhausted their retries and need user attention. */
  deadCount: number;
  /** Epoch ms of the last successful flush, or null. */
  lastSyncAt: number | null;
  /** Last error message surfaced by the engine, or null. */
  lastError: string | null;
  /** True while a flush is in flight. */
  isFlushing: boolean;
  /** Apply one engine event, updating the derived counters. */
  applyEvent: (event: SyncEvent) => void;
  /** Reset to the initial state (force-logout / account switch). */
  reset: () => void;
}

const INITIAL: Pick<
  SyncState,
  'pendingCount' | 'deadCount' | 'lastSyncAt' | 'lastError' | 'isFlushing'
> = {
  pendingCount: 0,
  deadCount: 0,
  lastSyncAt: null,
  lastError: null,
  isFlushing: false,
};

export const useSyncStore = create<SyncState>((set) => ({
  ...INITIAL,
  applyEvent: (event) =>
    set((state) => {
      switch (event.type) {
        case 'op_enqueued':
          return { pendingCount: state.pendingCount + 1 };
        case 'pending_count':
          return { pendingCount: event.count };
        case 'flush_started':
          return { isFlushing: true, lastError: null };
        case 'flush_completed':
          return { isFlushing: false, lastSyncAt: Date.now() };
        case 'op_applied':
          // The authoritative pending count arrives via 'pending_count'; here we
          // only clamp so the badge never shows a negative.
          return { pendingCount: Math.max(0, state.pendingCount - 1) };
        case 'op_dead':
          return { deadCount: state.deadCount + 1 };
        case 'op_error':
          return { lastError: event.error };
        default:
          return state;
      }
    }),
  reset: () => set({ ...INITIAL }),
}));
