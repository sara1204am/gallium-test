'use client';

// UX-001 — WebSocket store.
//
// `useWebSocket()` (UX-005) publishes its status and last frame here so the
// connectivity reconciler (`lib/sync/connectivity.ts`) and the
// `<WsStatusBanner />` can read WS health without each mounting their own
// socket. `wsDisconnectedSince` lets the reconciler classify a long-lived WS
// drop as `unstable` while HTTP is still reachable.
import { create } from 'zustand';
import type { WsStatus } from '@/hooks/useWebSocket';

export interface WsState {
  status: WsStatus;
  lastMessage: { event: string; payload: unknown } | null;
  /** Epoch ms when the WS last dropped (null while connected/idle). */
  wsDisconnectedSince: number | null;
  set: (partial: Partial<WsState>) => void;
}

export const useWsStore = create<WsState>((set) => ({
  status: 'idle',
  lastMessage: null,
  wsDisconnectedSince: null,
  set: (partial) => set(partial),
}));
