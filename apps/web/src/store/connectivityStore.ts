'use client';

// UX-001 — connectivity store.
//
// Holds the single source of truth for the app's connectivity status, derived
// from three signals: `navigator.onLine`, the HEAD /api/health probe
// (`lib/sync/connectivity.ts`), and the WebSocket status (`wsStore`). The
// `reconcileStatus` logic lives in `lib/sync/connectivity.ts`; this store is the
// dumb state container the probe and the worker write into.
import { create } from 'zustand';

/** All connectivity states the UI can render. */
export type ConnectivityStatus =
  | 'online'
  | 'offline'
  | 'syncing'
  | 'unstable'
  | 'session_expired'
  | 'error';

export interface ConnectivityTransition {
  at: number;
  from: ConnectivityStatus;
  to: ConnectivityStatus;
}

export interface ConnectivityState {
  status: ConnectivityStatus;
  lastTransition: ConnectivityTransition | null;
  /** Consecutive failed HEAD /api/health probes. */
  healthFailures: number;
  /** Epoch ms when the WS last dropped (null while connected). */
  wsDisconnectedSince: number | null;
  set: (partial: Partial<ConnectivityState>) => void;
}

export const useConnectivityStore = create<ConnectivityState>((set) => ({
  status: 'online',
  lastTransition: null,
  healthFailures: 0,
  wsDisconnectedSince: null,
  set: (partial) => set(partial),
}));
