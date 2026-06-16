// Centralized "session is dead" notifier. Both the data-layer silent refresh
// (authedFetch) and the generic API client (call) call this when the silent
// refresh fails so the UI reacts consistently:
//   1. Flip the connectivity store to `session_expired` (drives the
//      <SessionExpiredModal/>, the OfflineBadge, and any consumer that reads
//      `useConnectivityStore`).
//   2. Fire the `ga10:session_expired` CustomEvent for non-React listeners.
//   3. Broadcast `session_ended` on the cross-tab channel (AUTH-008) so every
//      other open tab mirrors the eviction instead of discovering it one-by-one
//      on their next request.
// Single source of truth — keep it that way. Do NOT import this from a server
// module (it touches the browser store / window).
import { useConnectivityStore } from '@/store/connectivityStore';
import { postSessionEnded, type SessionEndReason } from '@/lib/auth/session-channel';

export const SESSION_EXPIRED_EVENT = 'ga10:session_expired';

/**
 * Apply the session-expired state to THIS tab only (flip the store + fire the
 * local event). Does NOT broadcast — used by the cross-tab channel handler when
 * another tab already announced the end, so there is no rebroadcast loop.
 */
export function markSessionExpiredLocal(): void {
  useConnectivityStore.getState().set({ status: 'session_expired' });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
  }
}

export function notifySessionExpired(reason: SessionEndReason = 'session_expired'): void {
  markSessionExpiredLocal();
  if (typeof window !== 'undefined') postSessionEnded(reason);
}

/**
 * Clear a stale `session_expired` status after a fresh login so the new session
 * starts from a clean connectivity state (the reconciler preserves
 * `session_expired` and would otherwise keep blocking online/offline
 * transitions). Safe to call unconditionally; only acts when needed.
 */
export function clearSessionExpired(): void {
  const store = useConnectivityStore.getState();
  if (store.status === 'session_expired') {
    store.set({ status: 'online', healthFailures: 0 });
  }
}
