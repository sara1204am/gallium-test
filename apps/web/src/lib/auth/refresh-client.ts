'use client';

// Silent-refresh fetch interceptor (Sync v2 / F4, AUTH-005).
//
// `authedFetch` wraps the browser `fetch` so that a 401 (expired 15-min access
// JWT) transparently triggers a single `/api/auth/refresh` rotation and the
// original request is retried once. Concurrent 401s share one in-flight
// refresh (the `refreshing` promise) so a burst of expired requests does not
// fire N rotations — which would otherwise trip the refresh reuse-detection.
//
// The refresh has THREE outcomes (AUTH-008), and they must be distinguished so
// a transient network blip is never mistaken for a dead session:
//   • 'rotated'  — the endpoint minted a fresh access token; replay the request.
//   • 'rejected' — the endpoint answered with a non-OK status (refresh token
//                  expired / compromised): the session is genuinely over, so we
//                  notify via the centralized session-expired handler (flips the
//                  connectivity store, fires `ga10:session_expired`, broadcasts
//                  to other tabs) and pause the sync engine so the outbox stops
//                  draining against a dead session.
//   • 'network'  — the refresh request itself threw (offline, DNS, the network
//                  dropped between the 401 and the refresh): we must NOT evict.
//                  Eviction would wedge the app in `session_expired` (the
//                  connectivity reconciler preserves that state forever) even
//                  though the user is merely offline. We surface a network error
//                  and let the connectivity probe mark the app offline; the next
//                  request retries the refresh.
import { notifySessionExpired } from '@/lib/auth/session-expired';

// Re-export for back-compat — components historically imported the event name
// from this module. New code should import from `lib/auth/session-expired`.
export { SESSION_EXPIRED_EVENT } from '@/lib/auth/session-expired';

export type RefreshResult = 'rotated' | 'rejected' | 'network';

let refreshing: Promise<RefreshResult> | null = null;

export async function authedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  let res = await fetch(input, { ...init, credentials: 'include' });
  if (res.status === 401) {
    const result = await refreshOnce();
    if (result === 'rotated') {
      res = await fetch(input, { ...init, credentials: 'include' });
    } else if (result === 'rejected') {
      await onSessionExpired();
      throw new Error('session_expired');
    } else {
      // 'network' — refresh couldn't reach the server. Don't evict; treat as a
      // transient failure so the caller / connectivity probe handles offline.
      throw new Error('network_error');
    }
  }
  return res;
}

/**
 * Perform at most one in-flight `/api/auth/refresh`. Coalesces concurrent
 * callers onto the same promise. Returns the rotation outcome so callers can
 * tell a genuine session end ('rejected') from a transient network failure
 * ('network').
 */
export async function refreshOnce(): Promise<RefreshResult> {
  if (refreshing) return refreshing;
  refreshing = (async (): Promise<RefreshResult> => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
      });
      return res.ok ? 'rotated' : 'rejected';
    } catch {
      return 'network';
    } finally {
      // Brief cooldown so a synchronous burst of retries reuses the result,
      // then clear so a genuinely-later 401 can refresh again.
      setTimeout(() => {
        refreshing = null;
      }, 100);
    }
  })();
  return refreshing;
}

/** Tear down the session client-side after an unrecoverable refresh rejection. */
async function onSessionExpired(): Promise<void> {
  notifySessionExpired();
  await pauseSyncQueue();
}

/**
 * Pause the sync engine so the outbox stops flushing against a dead session.
 * Best-effort + lazily imported so this module never pulls the worker bundle
 * into a non-syncing context (e.g. the login page).
 */
async function pauseSyncQueue(): Promise<void> {
  try {
    const { getSyncClient } = await import('@/lib/sync/sync.client');
    await getSyncClient().stop();
  } catch {
    // No engine in this context (SSR/login) — nothing to pause.
  }
}

/** Test hook — reset the in-flight refresh memo between cases. */
export function __resetRefreshClient(): void {
  refreshing = null;
}
