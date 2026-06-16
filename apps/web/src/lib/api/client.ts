// Low-level API client utilities shared across all api modules.
// All requests use same-origin cookies (ga10_token / ga10_refresh are HttpOnly;
// the browser attaches them automatically with `credentials: 'include'`).

import { isPublicPage } from '@/lib/auth/public-pages';
import { notifySessionExpired } from '@/lib/auth/session-expired';
import type { RefreshResult } from '@/lib/auth/refresh-client';

export class ApiError extends Error {
  constructor(public status: number, public code: string, public details?: unknown) {
    super(code);
  }
}

function formatError(e: unknown, t: (key: string, options?: Record<string, unknown>) => string): string {
  const code = e instanceof ApiError ? e.code : 'unknown';
  const knownCodes = ['invalid_credentials', 'account_disabled', 'rate_limited', 'invalid', 'credential_unknown', 'challenge_expired', 'network_error'] as const;
  if (knownCodes.includes(code as typeof knownCodes[number])) {
    return t(`login.errors.${code as typeof knownCodes[number]}`);
  }
  return t('login.errors.generic', { code });
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

// Redirect to the appropriate login page preserving the current path as
// ?next= so the user is returned here after re-authentication.
// `reason=session_expired` is appended so the login form can show a
// persistent banner explaining why the user landed on /login (without it,
// the user gets silently bounced and has no idea their session ended —
// see login-form.tsx `useEffect` for the banner).
// Guard: skip if we are already on a public page (e.g. wrong-password 401 on
// /login, or a background 401 on /reset-password/<token>).
// Only call this on a genuine auth rejection (refresh 'rejected'), never on a
// network failure — see `call()` below.
export function redirectOnUnauthorized(): void {
  if (typeof window === 'undefined') return;
  const { pathname, search } = window.location;
  if (isPublicPage(pathname)) return;
  // Mirror what `authedFetch` does: flip the connectivity store + fire the
  // session-expired event so the <SessionExpiredModal/> appears above the
  // navigation. Without this the user was silently redirected to /login with
  // no UI signal that the session had died.
  notifySessionExpired();
  const isPortal = pathname.startsWith('/portal');
  const next = encodeURIComponent(pathname + search);
  const target = isPortal ? '/portal/login' : '/login';
  window.location.replace(`${target}?reason=session_expired&next=${next}`);
}

// Sync v2 (F4, AUTH-005): coalesced single-flight silent refresh. A 401 from
// any `call()` triggers at most one `/api/auth/refresh` rotation shared across
// concurrent callers; on success the original request is retried once. Kept
// inline here (no worker import) so the generic API client stays light — the
// richer `authedFetch` (lib/auth/refresh-client.ts) additionally pauses the
// sync engine and is used by the data layer.
let refreshing: Promise<RefreshResult> | null = null;

async function refreshOnce(): Promise<RefreshResult> {
  if (refreshing) return refreshing;
  refreshing = (async (): Promise<RefreshResult> => {
    try {
      const res = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
      return res.ok ? 'rotated' : 'rejected';
    } catch {
      return 'network';
    } finally {
      setTimeout(() => {
        refreshing = null;
      }, 100);
    }
  })();
  return refreshing;
}

function isRefreshPath(path: string): boolean {
  return path.includes('/api/auth/refresh') || path.includes('/api/auth/login');
}

export async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  try {
    const doFetch = () =>
      fetch(path, {
        ...init,
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          ...(init.headers ?? {}),
        },
      });

    let res = await doFetch();

    // Silent refresh: an expired access JWT yields 401. Try to rotate once and
    // replay. Never recurse on the refresh/login endpoints themselves.
    let refreshResult: RefreshResult | null = null;
    if (res.status === 401 && !isRefreshPath(path)) {
      refreshResult = await refreshOnce();
      if (refreshResult === 'rotated') res = await doFetch();
    }

    let body: unknown = null;
    const text = await res.text();
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    if (!res.ok) {
      const err = (body as { error?: { code?: string; details?: unknown } } | null)?.error;
      const apiErr = new ApiError(res.status, err?.code ?? 'http_error', err?.details);
      // Only evict on a genuine auth rejection. If the refresh itself failed
      // because the network was unreachable ('network'), do NOT redirect —
      // that would falsely wedge the app into `session_expired` while merely
      // offline; the connectivity probe handles the offline state instead.
      if (apiErr.status === 401 && refreshResult !== 'network') redirectOnUnauthorized();
      throw apiErr;
    }
    return body as T;
  } catch (e) {
    // Re-throw ApiError as-is (e.g. HTTP 401 thrown from the try block above).
    if (e instanceof ApiError) throw e;
    // Network failure (offline, DNS, CORS, etc.)
    const networkErr = new ApiError(0, 'network_error', e instanceof Error ? e.message : String(e));
    throw networkErr;
  }
}

export function getCsrfToken(): string | null {
  return readCookie('ga10_csrf');
}
