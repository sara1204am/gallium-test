'use client';

// UX-004 — real connectivity probe.
//
// `navigator.onLine` only reflects whether the OS has *a* network, not whether
// our server is reachable (captive portals, dead backends, etc.). This module
// adds a truth signal: a `HEAD /api/health` every 60 s plus immediate probes on
// the browser online/offline events. Three consecutive failures flip the status
// to `offline`; a long-lived WS drop (while HTTP still answers) is `unstable`.
//
// It writes the reconciled status into `connectivityStore`; the UI reacts via
// `useConnectivity()`. Reads WS health from `wsStore` (published by
// `useWebSocket`).
import {
  type ConnectivityStatus,
  useConnectivityStore,
} from '@/store/connectivityStore';
import { useWsStore } from '@/store/wsStore';

const PROBE_INTERVAL_MS = 60_000;
const PROBE_TIMEOUT_MS = 3_000;
const FAILURE_THRESHOLD = 3;
/** A WS drop older than this (while HTTP is fine) downgrades to `unstable`. */
const WS_UNSTABLE_AFTER_MS = 10_000;

let probeTimer: ReturnType<typeof setInterval> | null = null;
let onlineHandler: (() => void) | null = null;
let offlineHandler: (() => void) | null = null;

export type ReconcileReason =
  | 'probe_ok'
  | 'probe_fail'
  | 'navigator_online'
  | 'navigator_offline'
  | 'ws_connected'
  | 'ws_disconnected';

/** Start the periodic probe + browser event listeners (idempotent). */
export function startConnectivityProbe(): void {
  if (typeof window === 'undefined') return;
  if (probeTimer) return;
  probeTimer = setInterval(() => void probe(), PROBE_INTERVAL_MS);
  onlineHandler = () => reconcileStatus('navigator_online');
  offlineHandler = () => reconcileStatus('navigator_offline');
  window.addEventListener('online', onlineHandler);
  window.addEventListener('offline', offlineHandler);
  void probe();
}

/** Tear down the probe + listeners. */
export function stopConnectivityProbe(): void {
  if (probeTimer) {
    clearInterval(probeTimer);
    probeTimer = null;
  }
  if (typeof window !== 'undefined') {
    if (onlineHandler) window.removeEventListener('online', onlineHandler);
    if (offlineHandler) window.removeEventListener('offline', offlineHandler);
  }
  onlineHandler = null;
  offlineHandler = null;
}

/** One HEAD /api/health probe. Exposed for tests. */
export async function probe(): Promise<void> {
  if (typeof navigator === 'undefined') return;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch('/api/health', {
      method: 'HEAD',
      signal: ctrl.signal,
      credentials: 'include',
      cache: 'no-store',
    });
    if (res.ok) {
      useConnectivityStore.getState().set({ healthFailures: 0 });
      reconcileStatus('probe_ok');
    } else {
      bumpFailure();
    }
  } catch {
    bumpFailure();
  } finally {
    clearTimeout(timer);
  }
}

function bumpFailure(): void {
  const s = useConnectivityStore.getState();
  const failures = s.healthFailures + 1;
  s.set({ healthFailures: failures });
  reconcileStatus('probe_fail');
}

/**
 * Compute the next status from all signals and commit it (recording the
 * transition) only when it actually changes. Exposed for tests + the WS hook.
 */
export function reconcileStatus(_reason: ReconcileReason): void {
  const s = useConnectivityStore.getState();
  // Preserve a session_expired status until auth explicitly clears it — the
  // network may be fine but the user still can't write.
  if (s.status === 'session_expired') return;

  const navOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const ws = useWsStore.getState();
  const wsUnstable =
    ws.wsDisconnectedSince !== null &&
    Date.now() - ws.wsDisconnectedSince > WS_UNSTABLE_AFTER_MS;

  const next: ConnectivityStatus =
    s.healthFailures >= FAILURE_THRESHOLD
      ? 'offline'
      : !navOnline
        ? 'offline'
        : wsUnstable
          ? 'unstable'
          : 'online';

  if (next !== s.status) {
    s.set({
      status: next,
      lastTransition: { at: Date.now(), from: s.status, to: next },
    });
  }
}
