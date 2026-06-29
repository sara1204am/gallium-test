// @vitest-environment jsdom
/**
 * `anonymizer` API — thin wrappers over `/api/admin/anonymizer/*`. Unlike the
 * other api modules this one delegates to the SHARED `client.call()` (JSON
 * content-type baked in) and reads the CSRF token via `getCsrfToken()` into an
 * `X-CSRF-Token` header on mutations. We mock global `fetch` and assert method +
 * URL (+ body/header) and the parsed result. The error path uses a 403 so the
 * shared client's 401 refresh/redirect machinery never runs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as anon from './anonymizer';
import { ApiError } from './client';

type FetchMock = ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function mockFetch(body: unknown, status?: number): FetchMock {
  const fn = vi.fn(() => Promise.resolve(jsonResponse(body, status)));
  vi.stubGlobal('fetch', fn);
  return fn;
}

function lastCall(fn: FetchMock): { url: string; init: RequestInit } {
  const [url, init] = fn.mock.calls.at(-1) as [string, RequestInit];
  return { url, init: init ?? {} };
}

beforeEach(() => {
  document.cookie = 'ga10_csrf=csrf-anon';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('reads', () => {
  it('getAnonymizerLogs serializes status/cursor/limit', async () => {
    const fn = mockFetch({ items: [], nextCursor: null });
    await anon.getAnonymizerLogs({ status: 'FAILED', cursor: 'c1', limit: 10 });
    const { url } = lastCall(fn);
    expect(url.startsWith('/api/admin/anonymizer?')).toBe(true);
    expect(url).toContain('status=FAILED');
    expect(url).toContain('cursor=c1');
    expect(url).toContain('limit=10');
  });

  it('getAnonymizerLogs hits the bare endpoint with no params', async () => {
    const fn = mockFetch({ items: [], nextCursor: null });
    await anon.getAnonymizerLogs();
    expect(lastCall(fn).url).toBe('/api/admin/anonymizer');
  });

  it('getAnonymizerStats GETs the stats path', async () => {
    const fn = mockFetch({ total: 0, last30: 0, topFields: [], successRate: 1 });
    await anon.getAnonymizerStats();
    expect(lastCall(fn).url).toBe('/api/admin/anonymizer/stats');
  });

  it('searchEntities builds the entityType + q query', async () => {
    const fn = mockFetch({ items: [] });
    await anon.searchEntities('beneficiary', 'jo');
    const { url } = lastCall(fn);
    expect(url.startsWith('/api/admin/anonymizer/search?')).toBe(true);
    expect(url).toContain('entityType=beneficiary');
    expect(url).toContain('q=jo');
  });

  it('getEntityFields builds the entityType + entityId query', async () => {
    const fn = mockFetch({ fields: [] });
    await anon.getEntityFields('beneficiary', 'b1');
    const { url } = lastCall(fn);
    expect(url).toContain('entityType=beneficiary');
    expect(url).toContain('entityId=b1');
  });

  it('getBulkCandidates builds the entityType query', async () => {
    const fn = mockFetch({ items: [] });
    await anon.getBulkCandidates('beneficiary');
    expect(lastCall(fn).url).toBe('/api/admin/anonymizer/bulk?entityType=beneficiary');
  });
});

describe('mutations carry the X-CSRF-Token header', () => {
  it('detectAiFields POSTs the field names + csrf', async () => {
    const fn = mockFetch({ aiFields: [] });
    await anon.detectAiFields('beneficiary', ['notes']);
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/admin/anonymizer/detect');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ entityType: 'beneficiary', fieldNames: ['notes'] }));
    expect((init.headers as Record<string, string>)['X-CSRF-Token']).toBe('csrf-anon');
  });

  it('enqueueAnonymizerJob POSTs to the base path', async () => {
    const fn = mockFetch({ logId: 'l1', jobId: 'j1' });
    await anon.enqueueAnonymizerJob({ entityType: 'beneficiary', entityId: 'b1', fieldRules: [] });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/admin/anonymizer');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['X-CSRF-Token']).toBe('csrf-anon');
  });

  it('enqueueAnonymizerBulk POSTs to the bulk path', async () => {
    const fn = mockFetch({ created: [], skipped: [] });
    await anon.enqueueAnonymizerBulk({ entityType: 'beneficiary', entityIds: ['b1'], fieldRules: [] });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/admin/anonymizer/bulk');
    expect(init.method).toBe('POST');
  });
});

describe('presets', () => {
  it('listAnonymizerPresets GETs the presets base', async () => {
    const fn = mockFetch({ system: [], custom: [] });
    await anon.listAnonymizerPresets();
    expect(lastCall(fn).url).toBe('/api/admin/anonymizer/presets');
  });

  it('previewAnonymizerPresetRule encodes the rule into the query', async () => {
    const fn = mockFetch({ rule: 'mask', value: '***' });
    await anon.previewAnonymizerPresetRule('mask first 2');
    expect(lastCall(fn).url).toBe('/api/admin/anonymizer/presets?preview=1&rule=mask%20first%202');
  });

  it('createAnonymizerPreset POSTs the body + csrf', async () => {
    const fn = mockFetch({ id: 'p1' });
    await anon.createAnonymizerPreset({ name: 'N', rule: 'mask' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/admin/anonymizer/presets');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['X-CSRF-Token']).toBe('csrf-anon');
  });

  it('getAnonymizerPreset GETs the id', async () => {
    const fn = mockFetch({ id: 'p1' });
    await anon.getAnonymizerPreset('p1');
    expect(lastCall(fn).url).toBe('/api/admin/anonymizer/presets/p1');
  });

  it('updateAnonymizerPreset PATCHes the id', async () => {
    const fn = mockFetch({ id: 'p1' });
    await anon.updateAnonymizerPreset('p1', { name: 'X' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/admin/anonymizer/presets/p1');
    expect(init.method).toBe('PATCH');
  });

  it('deleteAnonymizerPreset DELETEs the id', async () => {
    const fn = mockFetch({ ok: true });
    await anon.deleteAnonymizerPreset('p1');
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual([
      '/api/admin/anonymizer/presets/p1',
      'DELETE',
    ]);
  });
});

describe('error path (403 — no redirect side-effects)', () => {
  it('throws ApiError with the server code', async () => {
    mockFetch({ error: { code: 'forbidden' } }, 403);
    await expect(anon.getAnonymizerStats()).rejects.toMatchObject({ status: 403, code: 'forbidden' });
    expect(ApiError).toBeDefined();
  });

  it('re-exports ApiError as AnonymizerApiError', () => {
    expect(anon.AnonymizerApiError).toBe(ApiError);
  });
});
