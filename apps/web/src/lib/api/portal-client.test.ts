// @vitest-environment jsdom
/**
 * `portal-client` — the typed fetch wrapper every /portal screen uses. Covers
 * verb mapping, query building, JSON-body serialization, CSRF on mutations,
 * the silent refresh-and-replay on 401, and the network/PortalApiError paths.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { portalApi, getPortalCsrfToken, PortalApiError } from './portal-client';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;
const lastUrl = () => String(fetchMock.mock.calls.at(-1)?.[0]);
const lastInit = () => fetchMock.mock.calls.at(-1)?.[1] as RequestInit;
const headers = () => lastInit().headers as Record<string, string>;

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ ok: true })));
  vi.stubGlobal('fetch', fetchMock);
  document.cookie = 'ga10_portal_csrf=portal-csrf';
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('verb + url shaping', () => {
  it('get builds a querystring, skipping nullish params, no body/csrf', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ items: [] }));
    const out = await portalApi.get('/api/portal/cases', { query: { status: 'open', page: 2, skip: null } });
    expect(out).toEqual({ items: [] });
    const url = lastUrl();
    expect(url).toContain('/api/portal/cases?');
    expect(url).toContain('status=open');
    expect(url).toContain('page=2');
    expect(url).not.toContain('skip=');
    expect(lastInit().method).toBe('GET');
    expect(headers()['x-csrf-token']).toBeUndefined();
  });

  it('post serializes the JSON body and echoes the portal csrf token', async () => {
    await portalApi.post('/api/portal/notes', { text: 'hello' });
    expect(lastUrl()).toBe('/api/portal/notes');
    expect(lastInit().method).toBe('POST');
    expect(headers()['x-csrf-token']).toBe('portal-csrf');
    expect(headers()['content-type']).toBe('application/json');
    expect(lastInit().body).toBe(JSON.stringify({ text: 'hello' }));
  });

  it('put / patch / del map to their verbs', async () => {
    await portalApi.put('/api/portal/x', { a: 1 });
    expect(lastInit().method).toBe('PUT');
    await portalApi.patch('/api/portal/x', { a: 1 });
    expect(lastInit().method).toBe('PATCH');
    await portalApi.del('/api/portal/x');
    expect(lastInit().method).toBe('DELETE');
  });

  it('getPortalCsrfToken reads the cookie', () => {
    expect(getPortalCsrfToken()).toBe('portal-csrf');
  });
});

describe('silent refresh on 401', () => {
  it('rotates once then replays the original request', async () => {
    let dataHits = 0;
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/portal/auth/refresh')) return Promise.resolve(jsonResponse({}, 200));
      dataHits += 1;
      return Promise.resolve(dataHits === 1 ? jsonResponse({}, 401) : jsonResponse({ data: 'ok' }, 200));
    });
    const out = await portalApi.get<{ data: string }>('/api/portal/me');
    expect(out).toEqual({ data: 'ok' });
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('/api/portal/auth/refresh'))).toBe(true);
  });

  it('throws PortalApiError (no refresh loop) when the request itself is the auth flow', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { code: 'invalid_credentials' } }, 401));
    await expect(portalApi.post('/api/portal/auth/login', {})).rejects.toMatchObject({
      status: 401,
      code: 'invalid_credentials',
    });
    // Never tried to refresh on the login path itself.
    expect(fetchMock.mock.calls.every((c) => !String(c[0]).includes('/api/portal/auth/refresh'))).toBe(true);
  });
});

describe('error paths', () => {
  it('maps a non-OK envelope to PortalApiError with code + requestId', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse({ error: { code: 'forbidden', requestId: 'r1' } }, 403)),
    );
    await expect(portalApi.get('/api/portal/x')).rejects.toBeInstanceOf(PortalApiError);
    await expect(portalApi.get('/api/portal/x')).rejects.toMatchObject({
      status: 403,
      code: 'forbidden',
      requestId: 'r1',
    });
  });

  it('wraps a thrown fetch as network_error', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(portalApi.get('/api/portal/x')).rejects.toMatchObject({ status: 0, code: 'network_error' });
  });
});
