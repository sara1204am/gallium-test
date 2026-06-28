// @vitest-environment jsdom
/**
 * `library` API client — `/api/library/*`.
 *
 * Private `call()` over global `fetch`: JSON content-type, optional
 * `x-csrf-token`, `204 → undefined`, and `error.details` carried onto the
 * thrown `ApiError`. We mock `fetch` + `selectBackend` (online) and assert
 * method + URL (+ body), the bulk Promise.allSettled aggregation, the
 * `{ item }` unwrap on restore, and the error path with details.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/data/selector', () => ({ selectBackend: () => 'online' }));
vi.mock('@/lib/data/repo-helpers', () => ({ repoGetMany: vi.fn(), repoGetOne: vi.fn() }));

import * as lib from './library';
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
  document.cookie = 'ga10_csrf=csrf-lib';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('reads', () => {
  it('listLibrary (online) serializes scalars + comma-joined multiselects', async () => {
    const body = { items: [], nextCursor: null, total: 0 };
    const fetchMock = mockFetchOnce(body);
    await expect(
      lib.listLibrary({ search: 'doc', types: ['document', 'image'], statuses: ['published'] }),
    ).resolves.toEqual(body);
    const { url } = lastCall(fetchMock);
    expect(url.startsWith('/api/library?')).toBe(true);
    expect(url).toContain('search=doc');
    expect(url).toContain('types=document%2Cimage');
    expect(url).toContain('statuses=published');
  });

  it('getLibraryItem (online) encodes the id', async () => {
    const fetchMock = mockFetchOnce({ id: 'a b' });
    await lib.getLibraryItem('a b');
    expect(lastCall(fetchMock).url).toBe('/api/library/a%20b');
  });

  it('listAttachments builds the entity query', async () => {
    const fetchMock = mockFetchOnce([]);
    await lib.listAttachments('beneficiary', 'b1');
    expect(lastCall(fetchMock).url).toBe(
      '/api/library/attachments?entityType=beneficiary&entityId=b1',
    );
  });
});

describe('mutations', () => {
  it('createLinkItem POSTs JSON with the csrf header', async () => {
    const fetchMock = mockFetchOnce({ id: 'L1' });
    await lib.createLinkItem({ name: 'L', type: 'link', url: 'https://x' });
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/library');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['x-csrf-token']).toBe('csrf-lib');
  });

  it('logLibraryAccess POSTs without a csrf header (csrf=false)', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal('fetch', fetchMock);
    await lib.logLibraryAccess('L1', 'view');
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/library/L1/log');
    expect(init.body).toBe(JSON.stringify({ actionType: 'view' }));
    expect((init.headers as Record<string, string>)['x-csrf-token']).toBeUndefined();
  });

  it('restoreLibraryVersion unwraps the { item } envelope', async () => {
    const item = { id: 'L1', name: 'restored' };
    mockFetchOnce({ item });
    await expect(lib.restoreLibraryVersion('L1', 'v2')).resolves.toEqual(item);
  });
});

describe('bulk helpers (Promise.allSettled aggregation)', () => {
  it('bulkPublishItems counts successes and collects failures', async () => {
    // First publish ok (200), second fails (500).
    const fn = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(jsonResponse({ error: { code: 'boom' } }, 500));
    vi.stubGlobal('fetch', fn);
    const res = await lib.bulkPublishItems(['ok1', 'bad1']);
    expect(res.updated).toBe(1);
    expect(res.failed).toHaveLength(1);
    expect(res.failed[0]?.id).toBe('bad1');
  });
});

describe('streaming helper bypasses call()', () => {
  it('askLibraryItemStream returns the raw Response and POSTs messages', async () => {
    const raw = new Response('stream-body', { status: 200 });
    const fn = vi.fn(() => Promise.resolve(raw));
    vi.stubGlobal('fetch', fn);
    const res = await lib.askLibraryItemStream('L1', [{ role: 'user', content: 'hi' }]);
    expect(res).toBe(raw);
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/library/L1/ask');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['x-csrf-token']).toBe('csrf-lib');
  });
});

describe('error path carries details', () => {
  it('throws ApiError with the Zod-shaped details', async () => {
    mockFetchOnce({ error: { code: 'invalid', details: { fileMime: ['magic_byte_mismatch'] } } }, 400);
    await lib
      .getLibraryItem('x')
      .then(() => { throw new Error('should have thrown'); })
      .catch((e: unknown) => {
        expect(e).toBeInstanceOf(ApiError);
        const err = e as ApiError;
        expect(err.status).toBe(400);
        expect(err.code).toBe('invalid');
        expect(err.details).toEqual({ fileMime: ['magic_byte_mismatch'] });
      });
  });
});
