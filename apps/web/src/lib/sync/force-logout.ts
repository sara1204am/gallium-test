'use client';

// Force-logout handler (Sync v2 / F4, AUTH-007).
//
// The server (worker WS) can push a `force_logout` frame — e.g. an admin
// disabled the account, a password was rotated elsewhere, or the refresh-token
// family was revoked for compromise. When that frame arrives we must destroy
// the local session: wipe all offline data (so the next user on this device
// never inherits stale rows) and hard-redirect to /login.
//
// `installForceLogoutHandler()` subscribes to `useWsStore` (where
// `useWebSocket` publishes the last frame) and returns an unsubscribe fn.
// `<AppShell>` installs it once on mount. The wipe goes through the sync
// worker's `wipeLocalData()` (which clears every Dexie table via
// device-db.wipeAll), guarded so a missing engine never blocks the redirect.
import { useWsStore } from '@/store/wsStore';
import { postSessionEnded } from '@/lib/auth/session-channel';

export const FORCE_LOGOUT_EVENT = 'force_logout';

let handled = false;

/**
 * Destroy the local session: wipe offline data and hard-redirect to /login.
 * Idempotent via the `handled` guard so a WS frame + a cross-tab broadcast of
 * the same logout never double-fire. Exported so the cross-tab channel handler
 * (AppShell) can replay it in tabs that never received the WS frame (e.g. a tab
 * whose token had expired and skipped the socket).
 */
export async function performForceLogout(broadcast = true): Promise<void> {
  if (handled) return; // a single frame must not redirect twice
  handled = true;
  // Propagate to other tabs so they wipe + redirect too (AUTH-008). Guarded by
  // `broadcast` so the channel-handler replay doesn't echo back out.
  if (broadcast) postSessionEnded('force_logout');
  try {
    const { getSyncClient } = await import('@/lib/sync/sync.client');
    await getSyncClient().wipeLocalData();
  } catch {
    // No engine in this context — best-effort wipe; still log the user out.
  }
  if (typeof window !== 'undefined') {
    window.location.href = '/login?reason=force_logout';
  }
}

/**
 * Subscribe to the WS store and trigger a force-logout when a `force_logout`
 * frame is observed. Returns an unsubscribe function.
 */
export function installForceLogoutHandler(): () => void {
  return useWsStore.subscribe((state) => {
    const msg = state.lastMessage;
    if (msg && msg.event === FORCE_LOGOUT_EVENT) {
      void performForceLogout();
    }
  });
}

/** Test hook — reset the once-guard between cases. */
export function __resetForceLogout(): void {
  handled = false;
}
