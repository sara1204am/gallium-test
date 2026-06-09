// Portal API client — the typed `fetch` wrapper every Beneficiary Portal v2
// screen uses to talk to `/api/portal/*`.
//
// Responsibilities:
//   - Same-origin cookies (the portal access token `ga10_portal_token` is
//     HttpOnly and attached automatically with `credentials: 'include'`).
//   - Double-submit CSRF: reads the non-HttpOnly `ga10_portal_csrf` cookie and
//     echoes it in `X-CSRF-Token` on every mutation (POST/PUT/PATCH/DELETE),
//     matching `withPortalAuth`'s `verifyPortalCsrf`.
//   - Response envelope: success route handlers return the data directly via
//     `json(data)`; errors return `{ error: { code, details?, requestId? } }`
//     (see src/server/http/response.ts). Errors throw a typed PortalApiError.
//   - Silent refresh: a 401 triggers at most one coalesced
//     `/api/portal/auth/refresh` rotation, then replays the original request.
//   - TanStack Query v5 friendly: thin `portalApi.get/post/put/patch/del`
//     helpers return parsed data and throw on error, so they drop straight into
//     `queryFn` / `mutationFn`.

import { isPublicPage } from '@/lib/auth/public-pages';

/** The portal's non-HttpOnly CSRF cookie (see server/auth/portal-cookies.ts). */
const PORTAL_CSRF_COOKIE = 'ga10_portal_csrf';

/** Typed error carrying the i18n-ready `code` from the response envelope. */
export class PortalApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly details?: unknown,
    public readonly requestId?: string,
  ) {
    super(code);
    this.name = 'PortalApiError';
  }
}

/** Standard error envelope shape from `error()` in server/http/response.ts. */
interface ErrorEnvelope {
  error?: { code?: string; details?: unknown; requestId?: string };
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/** The portal CSRF token, or null if absent (e.g. logged out / SSR). */
export function getPortalCsrfToken(): string | null {
  return readCookie(PORTAL_CSRF_COOKIE);
}

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Hard-redirect an unauthenticated visitor to the portal login, preserving the
 *  current path as `?next=`. Skips public pages to avoid bounce loops. */
function redirectToPortalLogin(): void {
  if (typeof window === 'undefined') return;
  const { pathname, search } = window.location;
  if (isPublicPage(pathname)) return;
  const next = encodeURIComponent(pathname + search);
  window.location.replace(`/portal/login?next=${next}`);
}

// Coalesced single-flight refresh: concurrent 401s share one rotation attempt.
let refreshing: Promise<boolean> | null = null;

async function refreshOnce(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const res = await fetch('/api/portal/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: csrfHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      setTimeout(() => {
        refreshing = null;
      }, 100);
    }
  })();
  return refreshing;
}

function csrfHeaders(): Record<string, string> {
  const token = getPortalCsrfToken();
  return token ? { 'x-csrf-token': token } : {};
}

function isAuthFlowPath(path: string): boolean {
  return path.includes('/api/portal/auth/refresh') || path.includes('/api/portal/auth/login');
}

export interface PortalRequestOptions extends Omit<RequestInit, 'body' | 'method'> {
  /** JSON body — serialized automatically. Use `rawBody` for FormData etc. */
  body?: unknown;
  /** Escape hatch for non-JSON bodies (FormData, Blob). Skips JSON headers. */
  rawBody?: BodyInit;
  /** Query params appended to the URL. */
  query?: Record<string, string | number | boolean | null | undefined>;
}

function buildUrl(path: string, query?: PortalRequestOptions['query']): string {
  if (!query) return path;
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v != null) usp.append(k, String(v));
  }
  const qs = usp.toString();
  return qs ? `${path}${path.includes('?') ? '&' : '?'}${qs}` : path;
}

/** Core request: serialize, send CSRF on mutations, refresh-and-replay on 401,
 *  parse the envelope, throw PortalApiError on failure. */
async function request<T>(
  method: string,
  path: string,
  options: PortalRequestOptions = {},
): Promise<T> {
  const { body, rawBody, query, headers, ...rest } = options;
  const url = buildUrl(path, query);
  const isMutation = MUTATION_METHODS.has(method);

  const baseHeaders: Record<string, string> = {
    ...(rawBody ? {} : { 'content-type': 'application/json' }),
    ...(isMutation ? csrfHeaders() : {}),
    ...((headers as Record<string, string>) ?? {}),
  };

  const payload: BodyInit | undefined = rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined);

  const doFetch = () =>
    fetch(url, {
      ...rest,
      method,
      credentials: 'include',
      headers: baseHeaders,
      body: payload,
    });

  try {
    let res = await doFetch();

    // Silent refresh: rotate once on an expired access token, then replay.
    if (res.status === 401 && !isAuthFlowPath(path)) {
      const refreshed = await refreshOnce();
      if (refreshed) res = await doFetch();
    }

    // Parse the body (tolerate empty 204 responses and non-JSON).
    let parsed: unknown = null;
    const text = await res.text();
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (!res.ok) {
      const env = (parsed as ErrorEnvelope | null)?.error;
      const err = new PortalApiError(
        res.status,
        env?.code ?? 'http_error',
        env?.details,
        env?.requestId,
      );
      if (err.status === 401) redirectToPortalLogin();
      throw err;
    }

    return parsed as T;
  } catch (e) {
    if (e instanceof PortalApiError) throw e;
    // Network failure (offline, DNS, CORS).
    throw new PortalApiError(0, 'network_error', e instanceof Error ? e.message : String(e));
  }
}

/** The portal API surface. Drop the methods straight into TanStack Query v5:
 *    useQuery({ queryKey, queryFn: () => portalApi.get<T>('/api/portal/...') })
 *    useMutation({ mutationFn: (input) => portalApi.post('/api/portal/...', input) })
 */
export const portalApi = {
  get: <T>(path: string, options?: PortalRequestOptions) => request<T>('GET', path, options),
  post: <T>(path: string, body?: unknown, options?: PortalRequestOptions) =>
    request<T>('POST', path, { ...options, body }),
  put: <T>(path: string, body?: unknown, options?: PortalRequestOptions) =>
    request<T>('PUT', path, { ...options, body }),
  patch: <T>(path: string, body?: unknown, options?: PortalRequestOptions) =>
    request<T>('PATCH', path, { ...options, body }),
  del: <T>(path: string, options?: PortalRequestOptions) => request<T>('DELETE', path, options),
};
