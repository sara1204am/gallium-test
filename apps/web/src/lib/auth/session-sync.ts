'use client';

// Cross-tab session sync handler (AUTH-008).
//
// Installed once by <AppShell>. Subscribes to the `ga10-auth` BroadcastChannel
// and applies another tab's session-lifecycle messages to THIS tab, locally
// (never re-broadcasting — that would echo around the tabs forever):
//   • session_ended / force_logout → wipe + hard-redirect here too (security:
//     a revoked/compromised session must not survive in any open tab).
//   • session_ended / session_expired | idle → show the SessionExpiredModal
//     here (non-destructive); the user re-authenticates when ready.
//   • session_started → clear a stale `session_expired` so a fresh login in one
//     tab unblocks the others.
import { subscribeSessionChannel } from '@/lib/auth/session-channel';
import { markSessionExpiredLocal, clearSessionExpired } from '@/lib/auth/session-expired';
import { performForceLogout } from '@/lib/sync/force-logout';

export function installSessionSyncHandler(): () => void {
  return subscribeSessionChannel((msg) => {
    if (msg.type === 'session_ended') {
      if (msg.reason === 'force_logout') {
        void performForceLogout(false); // replay locally, don't re-broadcast
      } else {
        markSessionExpiredLocal();
      }
    } else if (msg.type === 'session_started') {
      clearSessionExpired();
    }
  });
}
