'use client';

// Silent-refresh fetch interceptor (Sync v2 / F4, AUTH-005).
//
// `authedFetch` wraps the browser `fetch` so that a 401 (expired 15-min access
// JWT) transparently triggers a single `/api/auth/refresh` rotation and the
// original request is retried once. Concurrent 401s share one in-flight
// refresh (the `refreshing` promise) so a burst of expired requests does not
// fire N rotations — which would otherwise trip the refresh reuse-detection.
//
// If the refresh fails (refresh token expired / compromised / offline), the
// session is over: we flip the connectivity store to `session_expired`, pause
// the sync engine (so the outbox stops draining against a dead session and
// queued writes are preserved for the next login), and dispatch
// `ga10:session_expired` for the <SessionExpiredModal/> (AUTH-007).
import { useConnectivityStore } from '@/store/connectivityStore';

/** Custom event the SessionExpiredModal listens for. */
export const SESSION_EXPIRED_EVENT = 'ga10:session_expired';

let refreshing: Promise<boolean> | null = null;

export async function authedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  let res = await fetch(input, { ...init, credentials: 'include' });
  if (res.status === 401) {
    const refreshed = await refreshOnce();
    if (refreshed) {
      res = await fetch(input, { ...init, credentials: 'include' });
    } else {
      await onSessionExpired();
      throw new Error('session_expired');
    }
  }
  return res;
}

/**
 * Perform at most one in-flight `/api/auth/refresh`. Returns true if the access
 * token was rotated. Coalesces concurrent callers onto the same promise.
 */
export async function refreshOnce(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
      });
      return res.ok;
    } catch {
      return false;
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

/** Tear down the session client-side after an unrecoverable refresh failure. */
async function onSessionExpired(): Promise<void> {
  useConnectivityStore.getState().set({ status: 'session_expired' });
  await pauseSyncQueue();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
  }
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
