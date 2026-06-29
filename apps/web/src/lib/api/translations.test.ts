// @vitest-environment jsdom
/**
 * `translations` API client — `/api/translations/*` + `/api/i18n/*`.
 *
 * The private `call()` adds the `x-csrf-token` header (from `ga10_csrf`),
 * serializes `body` to JSON, and folds `query` into the URL. It also retries
 * ONCE on a 401 `token_missing` (post-login cookie race). We mock `fetch` and
 * `selectBackend` (online), assert method + URL (+ body/query), and cover the
 * single-retry + the AIConfigurationError mapping.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/data/selector', () => ({ selectBackend: () => 'online' }));
vi.mock('@/lib/data/repo-helpers', () => ({ repoGetMany: vi.fn(), repoGetOne: vi.fn() }));

import * as tr from './translations';
import { ApiError } from './client';

type FetchMock = ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function mockFetchOnce(body: unknown, status?: number): FetchMock {
  const fn = vi.fn(() => Promise.resolve(jsonResponse(body, status)));
  vi.stubGlobal('fetch', fn);
  return fn;
}

function lastCall(fn: FetchMock): { url: string; init: RequestInit } {
  const [url, init] = fn.mock.calls.at(-1) as [string, RequestInit];
  return { url, init: init ?? {} };
}

beforeEach(() => {
  document.cookie = 'ga10_csrf=csrf-abc';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('reads', () => {
  it('listKeys (online) folds params into the query string', async () => {
    const body = { keys: [], total: 0, page: 1, pageSize: 50 };
    const fetchMock = mockFetchOnce(body);
    await expect(tr.listKeys({ page: 2, search: 'foo', orphaned: true })).resolves.toEqual(body);
    const { url } = lastCall(fetchMock);
    expect(url.startsWith('/api/translations/keys?')).toBe(true);
    expect(url).toContain('page=2');
    expect(url).toContain('search=foo');
    expect(url).toContain('orphaned=true');
  });

  it('getKey (online) GETs the by-id path', async () => {
    const fetchMock = mockFetchOnce({ id: 'k1' });
    await tr.getKey('k1');
    expect(lastCall(fetchMock).url).toBe('/api/translations/keys/k1');
  });

  it('getI18nCatalog encodes the lang param', async () => {
    const fetchMock = mockFetchOnce({ version: 3, messages: {} });
    await expect(tr.getI18nCatalog('en-US')).resolves.toEqual({ version: 3, messages: {} });
    expect(lastCall(fetchMock).url).toBe('/api/i18n/catalog?lang=en-US');
  });

  it('checkUnique passes its args as query params', async () => {
    const fetchMock = mockFetchOnce({ keyPathTaken: false, codeTaken: true });
    await tr.checkUnique({ keyPath: 'a.b', excludeId: 'x' });
    const { url } = lastCall(fetchMock);
    expect(url).toContain('/api/translations/keys/check-unique?');
    expect(url).toContain('keyPath=a.b');
    expect(url).toContain('excludeId=x');
  });
});

describe('mutations (csrf + json body)', () => {
  it('createKey POSTs a JSON body with the csrf header', async () => {
    const fetchMock = mockFetchOnce({ id: 'k' });
    await tr.createKey({ keyPath: 'a.b', values: { en: { value: 'Hi' } } });
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/translations/keys');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ keyPath: 'a.b', values: { en: { value: 'Hi' } } }));
    expect((init.headers as Record<string, string>)['x-csrf-token']).toBe('csrf-abc');
  });

  it('updateKey PUTs to the by-id path', async () => {
    const fetchMock = mockFetchOnce({ id: 'k' });
    await tr.updateKey('k', { description: 'd' });
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/translations/keys/k');
    expect(init.method).toBe('PUT');
  });

  it('deleteKey DELETEs', async () => {
    const fetchMock = mockFetchOnce({ ok: true });
    await tr.deleteKey('k');
    expect(lastCall(fetchMock).init.method).toBe('DELETE');
  });

  it('bulkDeleteKeys POSTs the id list', async () => {
    const fetchMock = mockFetchOnce({ deleted: 2 });
    await tr.bulkDeleteKeys(['a', 'b']);
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/translations/keys/bulk-delete');
    expect(init.body).toBe(JSON.stringify({ ids: ['a', 'b'] }));
  });

  it('aiApplyBulkReview merges method + query + body', async () => {
    const fetchMock = mockFetchOnce({ applied: 1, skipped: 0 });
    await tr.aiApplyBulkReview('batch-1', ['i1']);
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/translations/ai/batches/batch-1?kind=bulk-review');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ approvedIds: ['i1'] }));
  });
});

describe('token_missing single retry', () => {
  it('retries once on a 401 token_missing and resolves on the second try', async () => {
    const fn = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: { code: 'token_missing' } }, 401))
      .mockResolvedValueOnce(jsonResponse({ version: 5 }));
    vi.stubGlobal('fetch', fn);
    await expect(tr.getPublishedVersion()).resolves.toEqual({ version: 5 });
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('does NOT retry on a different 401 code', async () => {
    const fn = vi.fn().mockResolvedValue(jsonResponse({ error: { code: 'forbidden' } }, 401));
    vi.stubGlobal('fetch', fn);
    await expect(tr.getPublishedVersion()).rejects.toMatchObject({ status: 401, code: 'forbidden' });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('AI configuration error mapping', () => {
  it('maps 503 ai_not_configured to AIConfigurationError', async () => {
    mockFetchOnce({ error: { code: 'ai_not_configured' } }, 503);
    await expect(tr.aiValidate({ keyId: 'k' })).rejects.toBeInstanceOf(tr.AIConfigurationError);
  });

  it('rethrows other ApiErrors untouched', async () => {
    mockFetchOnce({ error: { code: 'boom' } }, 500);
    await expect(tr.aiValidate({ keyId: 'k' })).rejects.toBeInstanceOf(ApiError);
  });
});
