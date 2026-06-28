// @vitest-environment jsdom
/**
 * `address-book` API client — `/api/address-book/*`.
 *
 * Private `call()` over global `fetch`: JSON content-type, optional
 * `x-csrf-token`, and `204 → undefined`. We mock `fetch` + `selectBackend`
 * (online) and assert method + URL (+ body) and the parsed result, plus the
 * pure URL-builder helpers and the error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/data/selector', () => ({ selectBackend: () => 'online' }));
vi.mock('@/lib/data/repo-helpers', () => ({ repoGetMany: vi.fn(), repoGetOne: vi.fn() }));

import * as ab from './address-book';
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
  document.cookie = 'ga10_csrf=csrf-ab';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('reads', () => {
  it('listContacts (online) serializes scalar + boolean filters into the query', async () => {
    const body = { items: [], nextCursor: null };
    const fetchMock = mockFetchOnce(body);
    await expect(
      ab.listContacts({ search: 'jo', status: true, hasEmail: false, tags: ['a', 'b'] }),
    ).resolves.toEqual(body);
    const { url } = lastCall(fetchMock);
    expect(url.startsWith('/api/address-book?')).toBe(true);
    expect(url).toContain('search=jo');
    expect(url).toContain('status=true');
    expect(url).toContain('hasEmail=false');
    expect(url).toContain('tags=a%2Cb');
  });

  it('listContacts with no opts hits the bare endpoint', async () => {
    const fetchMock = mockFetchOnce({ items: [], nextCursor: null });
    await ab.listContacts();
    expect(lastCall(fetchMock).url).toBe('/api/address-book');
  });

  it('getContact (online) encodes the id', async () => {
    const fetchMock = mockFetchOnce({ id: 'c 1' });
    await ab.getContact('c 1');
    expect(lastCall(fetchMock).url).toBe('/api/address-book/c%201');
  });

  it('listTags appends officeId when given', async () => {
    const fetchMock = mockFetchOnce([]);
    await ab.listTags('off-1');
    expect(lastCall(fetchMock).url).toBe('/api/address-book/tags?officeId=off-1');
  });
});

describe('mutations', () => {
  it('createContact POSTs JSON with the csrf header', async () => {
    const fetchMock = mockFetchOnce({ id: 'new' });
    await ab.createContact({ firstName: 'A', lastName: 'B' });
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/address-book');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ firstName: 'A', lastName: 'B' }));
    expect((init.headers as Record<string, string>)['x-csrf-token']).toBe('csrf-ab');
  });

  it('updateContact PUTs to the encoded id', async () => {
    const fetchMock = mockFetchOnce({ id: 'c1' });
    await ab.updateContact('c1', { firstName: 'Z' });
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/address-book/c1');
    expect(init.method).toBe('PUT');
  });

  it('deleteContact returns undefined on a 204 response', async () => {
    const fn = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal('fetch', fn);
    await expect(ab.deleteContact('c1')).resolves.toBeUndefined();
    expect(lastCall(fn).init.method).toBe('DELETE');
  });

  it('mergeContacts POSTs the target/source pair', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal('fetch', fetchMock);
    await ab.mergeContacts('t1', 's1');
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/address-book/merge');
    expect(init.body).toBe(JSON.stringify({ targetId: 't1', sourceId: 's1' }));
  });

  it('enrichContact defaults the provider to hunter', async () => {
    const fetchMock = mockFetchOnce({ id: 'c1' });
    await ab.enrichContact('c1');
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/address-book/c1/enrich');
    expect(init.body).toBe(JSON.stringify({ provider: 'hunter' }));
  });

  it('confirmImport defaults the strategy to skip', async () => {
    const fetchMock = mockFetchOnce({ created: 0, updated: 0, skipped: 0 });
    await ab.confirmImport([{ firstName: 'A', lastName: 'B' }]);
    const { init } = lastCall(fetchMock);
    expect(init.body).toBe(
      JSON.stringify({ rows: [{ firstName: 'A', lastName: 'B' }], strategy: 'skip', officeId: undefined }),
    );
  });
});

describe('URL helpers (no fetch)', () => {
  it('vcardUrl / qrCodeUrl encode the id', () => {
    expect(ab.vcardUrl('c 1')).toBe('/api/address-book/c%201/vcard');
    expect(ab.qrCodeUrl('c/1')).toBe('/api/address-book/c%2F1/qrcode');
  });

  it('exportUrl builds the format + filter query', () => {
    const url = ab.exportUrl('csv', { officeId: 'o1', tags: ['x', 'y'], ids: ['a', 'b'] });
    expect(url.startsWith('/api/address-book/export?')).toBe(true);
    expect(url).toContain('format=csv');
    expect(url).toContain('officeId=o1');
    expect(url).toContain('tags=x%2Cy');
    expect(url).toContain('ids=a%2Cb');
  });

  it('importTemplateUrl defaults to csv', () => {
    expect(ab.importTemplateUrl()).toBe('/api/address-book/import/template?format=csv');
    expect(ab.importTemplateUrl('xlsx')).toBe('/api/address-book/import/template?format=xlsx');
  });
});

describe('error path', () => {
  it('throws ApiError carrying the server code', async () => {
    mockFetchOnce({ error: { code: 'not_found' } }, 404);
    await expect(ab.getContact('nope')).rejects.toMatchObject({ status: 404, code: 'not_found' });
    mockFetchOnce({ error: { code: 'not_found' } }, 404);
    await expect(ab.getContact('nope')).rejects.toBeInstanceOf(ApiError);
  });
});
