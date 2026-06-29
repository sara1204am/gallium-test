// @vitest-environment jsdom
/**
 * `address-book` API — coverage top-up for the wrappers NOT exercised by
 * `address-book.test.ts`. Same harness: mock global `fetch` + `selectBackend`
 * (online) and assert method + URL (+ body). The offline read branches drive
 * `repoGetMany` / `repoGetOne`; `previewImport` asserts the FormData multipart
 * body. Error tests use a 403.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const selectBackendMock = vi.fn(() => 'online');
const repoGetManyMock = vi.fn();
const repoGetOneMock = vi.fn();

vi.mock('@/lib/data/selector', () => ({ selectBackend: () => selectBackendMock() }));
vi.mock('@/lib/data/repo-helpers', () => ({
  repoGetMany: (...a: unknown[]) => repoGetManyMock(...a),
  repoGetOne: (...a: unknown[]) => repoGetOneMock(...a),
}));

import * as ab from './address-book';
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

function mockFetch204(): FetchMock {
  const fn = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
  vi.stubGlobal('fetch', fn);
  return fn;
}

function lastCall(fn: FetchMock): { url: string; init: RequestInit } {
  const [url, init] = fn.mock.calls.at(-1) as [string, RequestInit];
  return { url, init: init ?? {} };
}

beforeEach(() => {
  document.cookie = 'ga10_csrf=csrf-ab';
  selectBackendMock.mockReturnValue('online');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('contact deletions + duplicates', () => {
  it('hardDeleteContact DELETEs the hard-delete path', async () => {
    const fn = mockFetch204();
    await ab.hardDeleteContact('c1');
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual([
      '/api/address-book/c1/hard-delete',
      'DELETE',
    ]);
  });

  it('detectDuplicates appends officeId when given', async () => {
    const fn = mockFetch([]);
    await ab.detectDuplicates('c1');
    expect(lastCall(fn).url).toBe('/api/address-book/c1/duplicates');
    await ab.detectDuplicates('c1', 'o1');
    expect(lastCall(fn).url).toBe('/api/address-book/c1/duplicates?officeId=o1');
  });
});

describe('data quality + saved searches', () => {
  it('getDataQuality appends officeId when given', async () => {
    const fn = mockFetch({ total: 0 });
    await ab.getDataQuality('o1');
    expect(lastCall(fn).url).toBe('/api/address-book/quality?officeId=o1');
  });

  it('listSavedSearches GETs (with optional officeId)', async () => {
    const fn = mockFetch([]);
    await ab.listSavedSearches();
    expect(lastCall(fn).url).toBe('/api/address-book/saved-searches');
    await ab.listSavedSearches('o1');
    expect(lastCall(fn).url).toBe('/api/address-book/saved-searches?officeId=o1');
  });

  it('createSavedSearch POSTs the body', async () => {
    const fn = mockFetch({ id: 'ss1' });
    await ab.createSavedSearch({ name: 'N', filters: { search: 'jo' } });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/address-book/saved-searches');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['x-csrf-token']).toBe('csrf-ab');
  });

  it('deleteSavedSearch DELETEs the id', async () => {
    const fn = mockFetch204();
    await ab.deleteSavedSearch('ss1');
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual([
      '/api/address-book/saved-searches/ss1',
      'DELETE',
    ]);
  });
});

describe('import preview (FormData)', () => {
  it('previewImport POSTs FormData with the csrf header', async () => {
    const fn = mockFetch({ rows: [], total: 0, parseErrors: [] });
    await ab.previewImport(new File(['a,b'], 'c.csv', { type: 'text/csv' }), { format: 'csv', officeId: 'o1' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/address-book/import/preview');
    expect(init.method).toBe('POST');
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.headers as Record<string, string>)['x-csrf-token']).toBe('csrf-ab');
  });

  it('previewImport throws ApiError on a non-OK response', async () => {
    mockFetch({ error: { code: 'bad_file' } }, 400);
    await expect(
      ab.previewImport(new File(['x'], 'c.csv', { type: 'text/csv' })),
    ).rejects.toMatchObject({ status: 400, code: 'bad_file' });
  });
});

describe('comms log + messaging', () => {
  it('listCommsLog builds the cursor/limit query', async () => {
    const fn = mockFetch({ items: [], nextCursor: null });
    await ab.listCommsLog('c1', { cursor: 'x', limit: 5 });
    const { url } = lastCall(fn);
    expect(url).toContain('/api/address-book/c1/comms?');
    expect(url).toContain('cursor=x');
    expect(url).toContain('limit=5');
  });

  it('listCommsLog omits the query with no opts', async () => {
    const fn = mockFetch({ items: [], nextCursor: null });
    await ab.listCommsLog('c1');
    expect(lastCall(fn).url).toBe('/api/address-book/c1/comms');
  });

  it('addCommsLog POSTs the entry', async () => {
    const fn = mockFetch({ id: 'log1' });
    await ab.addCommsLog('c1', { actionType: 'note', body: 'b' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/address-book/c1/comms');
    expect(init.method).toBe('POST');
  });

  it('sendEmail / sendSms POST their endpoints', async () => {
    const fn = mockFetch204();
    await ab.sendEmail('c1', { to: 'x@y.z', subject: 's', body: 'b' });
    expect(lastCall(fn).url).toBe('/api/address-book/c1/send-email');
    await ab.sendSms('c1', { to: '+1', body: 'hi' });
    expect(lastCall(fn).url).toBe('/api/address-book/c1/send-sms');
  });
});

describe('relationships', () => {
  it('listRelationships GETs the path', async () => {
    const fn = mockFetch([]);
    await ab.listRelationships('c1');
    expect(lastCall(fn).url).toBe('/api/address-book/c1/relationships');
  });

  it('addRelationship POSTs the body', async () => {
    const fn = mockFetch({ id: 'r1' });
    await ab.addRelationship('c1', { toId: 'c2', relationshipType: 'spouse' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/address-book/c1/relationships');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ toId: 'c2', relationshipType: 'spouse' }));
  });

  it('removeRelationship DELETEs the nested id', async () => {
    const fn = mockFetch204();
    await ab.removeRelationship('c1', 'r1');
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual([
      '/api/address-book/c1/relationships/r1',
      'DELETE',
    ]);
  });
});

describe('offline read branches', () => {
  it('listContacts (offline) reads + in-memory filters by tags/hasEmail/hasPhone', async () => {
    selectBackendMock.mockReturnValue('offline');
    repoGetManyMock.mockResolvedValue([
      { id: '1', tags: ['vip'], emails: ['a@b.c'], phones: [], email: null, phone: null },
      { id: '2', tags: [], emails: [], phones: [], email: null, phone: null },
    ]);
    const out = await ab.listContacts({ tags: ['vip'], hasEmail: true });
    expect(out.items).toHaveLength(1);
    expect(out.items[0]?.id).toBe('1');
    expect(out.nextCursor).toBeNull();
  });

  it('getContact (offline) returns the cached row, or throws 404', async () => {
    selectBackendMock.mockReturnValue('offline');
    repoGetOneMock.mockResolvedValueOnce({ id: 'c1' });
    await expect(ab.getContact('c1')).resolves.toEqual({ id: 'c1' });
    repoGetOneMock.mockResolvedValueOnce(null);
    await expect(ab.getContact('missing')).rejects.toMatchObject({ status: 404, code: 'not_found' });
  });
});

describe('error path (403 — no redirect side-effects)', () => {
  it('throws ApiError with the server code', async () => {
    mockFetch({ error: { code: 'forbidden' } }, 403);
    await expect(ab.getDataQuality()).rejects.toMatchObject({ status: 403, code: 'forbidden' });
    expect(ApiError).toBeDefined();
  });
});
