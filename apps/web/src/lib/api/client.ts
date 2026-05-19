// Low-level API client utilities shared across all api modules.
// All requests use same-origin cookies (zn45_token / zn45_refresh are HttpOnly;
// the browser attaches them automatically with `credentials: 'include'`).

export class ApiError extends Error {
  constructor(public status: number, public code: string, public details?: unknown) {
    super(code);
  }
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
// Guard: skip if we are already on a login page (e.g. wrong-password 401).
export function redirectOnUnauthorized(): void {
  if (typeof window === 'undefined') return;
  const { pathname, search } = window.location;
  const onLoginPage = pathname === '/login' || pathname === '/portal/login';
  if (onLoginPage) return;
  const isPortal = pathname.startsWith('/portal');
  const next = encodeURIComponent(pathname + search);
  window.location.replace(`${isPortal ? '/portal/login' : '/login'}?next=${next}`);
}

export async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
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
    // Expired / missing session: trigger login redirect before throwing so
    // every caller (useQuery, raw useEffect, etc.) is covered without
    // requiring each callsite to handle 401 individually.
    if (apiErr.status === 401) redirectOnUnauthorized();
    throw apiErr;
  }
  return body as T;
}

export function getCsrfToken(): string | null {
  return readCookie('zn45_csrf');
}
