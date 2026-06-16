// Centralized "session is dead" notifier. Both the data-layer silent refresh
// (authedFetch) and the generic API client (call) call this when the silent
// refresh fails so the UI reacts consistently:
//   1. Flip the connectivity store to `session_expired` (drives the
//      <SessionExpiredModal/>, the OfflineBadge, and any consumer that reads
//      `useConnectivityStore`).
//   2. Fire the `ga10:session_expired` CustomEvent for non-React listeners.
// Single source of truth — keep it that way. Do NOT import this from a server
// module (it touches the browser store / window).
import { useConnectivityStore } from '@/store/connectivityStore';

export const SESSION_EXPIRED_EVENT = 'ga10:session_expired';

export function notifySessionExpired(): void {
  useConnectivityStore.getState().set({ status: 'session_expired' });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
  }
}
