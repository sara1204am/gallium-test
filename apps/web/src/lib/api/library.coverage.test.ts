// @vitest-environment jsdom
/**
 * `library` API — coverage top-up for the wrappers NOT exercised by
 * `library.test.ts`. Same harness: mock global `fetch` + `selectBackend`
 * (online) and assert method + URL (+ body). The offline read branches drive
 * `repoGetMany` / `repoGetOne`. Error tests use a 403 so no redirect fires.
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

import * as lib from './library';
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
  document.cookie = 'ga10_csrf=csrf-lib';
  selectBackendMock.mockReturnValue('online');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('single-item mutations', () => {
  it('initFileUpload POSTs to /upload with csrf', async () => {
    const fn = mockFetch({ id: 'u1' });
    await lib.initFileUpload({ name: 'n', type: 'document', fileName: 'f', fileMime: 'application/pdf', fileSize: 10 });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/library/upload');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['x-csrf-token']).toBe('csrf-lib');
  });

  it('confirmFileUpload POSTs to the confirm path', async () => {
    const fn = mockFetch({ id: 'L1' });
    await lib.confirmFileUpload('L1');
    expect(lastCall(fn).url).toBe('/api/library/upload/L1/confirm');
  });

  it('updateLibraryItem PUTs the partial body', async () => {
    const fn = mockFetch({ id: 'L1' });
    await lib.updateLibraryItem('L1', { name: 'X' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/library/L1');
    expect(init.method).toBe('PUT');
    expect(init.body).toBe(JSON.stringify({ name: 'X' }));
  });

  it('publishLibraryItem / archiveLibraryItem POST their endpoints', async () => {
    const fn = mockFetch204();
    await lib.publishLibraryItem('L1');
    expect(lastCall(fn).url).toBe('/api/library/L1/publish');
    await lib.archiveLibraryItem('L1');
    expect(lastCall(fn).url).toBe('/api/library/L1/archive');
  });

  it('deleteLibraryItem DELETEs', async () => {
    const fn = mockFetch204();
    await lib.deleteLibraryItem('L1');
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual(['/api/library/L1', 'DELETE']);
  });

  it('getDownloadUrl GETs the download path', async () => {
    const fn = mockFetch({ url: 'https://x', filename: 'f' });
    await expect(lib.getDownloadUrl('L1')).resolves.toEqual({ url: 'https://x', filename: 'f' });
    expect(lastCall(fn).url).toBe('/api/library/L1/download');
  });
});

describe('bulk helpers (Promise.allSettled)', () => {
  it('bulkArchiveItems aggregates results', async () => {
    const fn = vi
      .fn()
      .mockImplementationOnce(() => Promise.resolve(new Response(null, { status: 204 })))
      .mockImplementationOnce(() => Promise.resolve(jsonResponse({ error: { code: 'boom' } }, 500)));
    vi.stubGlobal('fetch', fn);
    const res = await lib.bulkArchiveItems(['ok', 'bad']);
    expect(res.updated).toBe(1);
    expect(res.failed[0]?.id).toBe('bad');
  });

  it('bulkTagItems PUTs each item with the tags', async () => {
    const fn = mockFetch({ id: 'x' });
    const res = await lib.bulkTagItems(['a', 'b'], ['t1']);
    expect(res.updated).toBe(2);
    // last call updates item 'b' with tags
    expect(lastCall(fn).init.body).toBe(JSON.stringify({ tags: ['t1'] }));
  });
});

describe('attachments', () => {
  it('attachToEntity POSTs the link payload', async () => {
    const fn = mockFetch({ id: 'at1' });
    await lib.attachToEntity({ libraryId: 'L1', entityType: 'beneficiary', entityId: 'b1' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/library/attachments');
    expect(init.method).toBe('POST');
  });

  it('detachFromEntity DELETEs the attachment', async () => {
    const fn = mockFetch204();
    await lib.detachFromEntity('at1');
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual([
      '/api/library/attachments/at1',
      'DELETE',
    ]);
  });
});

describe('multipart upload', () => {
  it('initMultipartUpload POSTs the init body', async () => {
    const fn = mockFetch({ sessionId: 's1' });
    await lib.initMultipartUpload({ name: 'n', type: 'video', fileName: 'f', fileMime: 'video/mp4', fileSize: 99 });
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual([
      '/api/library/upload/multipart',
      'POST',
    ]);
  });

  it('getMultipartStatus GETs the session', async () => {
    const fn = mockFetch({ parts: [] });
    await lib.getMultipartStatus('s1');
    expect(lastCall(fn).url).toBe('/api/library/upload/multipart/s1');
  });

  it('presignMultipartPart POSTs the part number', async () => {
    const fn = mockFetch({ url: 'https://x' });
    await lib.presignMultipartPart('s1', 3);
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/library/upload/multipart/s1/part');
    expect(init.body).toBe(JSON.stringify({ partNumber: 3 }));
  });

  it('completeMultipartUpload POSTs the complete body', async () => {
    const fn = mockFetch({ id: 'L1' });
    await lib.completeMultipartUpload('s1', { parts: [{ partNumber: 1, etag: 'e' }] });
    expect(lastCall(fn).url).toBe('/api/library/upload/multipart/s1/complete');
  });

  it('abortMultipartUpload POSTs the abort', async () => {
    const fn = mockFetch204();
    await lib.abortMultipartUpload('s1');
    expect(lastCall(fn).url).toBe('/api/library/upload/multipart/s1/abort');
  });

  it('replaceFileInit POSTs the replace init', async () => {
    const fn = mockFetch({ id: 'u2' });
    await lib.replaceFileInit('L1', { fileName: 'f', fileMime: 'application/pdf', fileSize: 5 });
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual(['/api/library/L1/replace', 'POST']);
  });
});

describe('quicklink + favorites', () => {
  it('enableQuickLink POSTs, disableQuickLink DELETEs', async () => {
    const fn = mockFetch({ quickLink: 'q', url: 'https://x' });
    await lib.enableQuickLink('L1');
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual(['/api/library/L1/quick-link', 'POST']);
    const del = mockFetch204();
    await lib.disableQuickLink('L1');
    expect([lastCall(del).url, lastCall(del).init.method]).toEqual(['/api/library/L1/quick-link', 'DELETE']);
  });

  it('favoriteItem POSTs, unfavoriteItem DELETEs', async () => {
    const fn = mockFetch({ favorited: true });
    await lib.favoriteItem('L1');
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual(['/api/library/L1/favorite', 'POST']);
    const un = mockFetch({ favorited: false });
    await lib.unfavoriteItem('L1');
    expect([lastCall(un).url, lastCall(un).init.method]).toEqual(['/api/library/L1/favorite', 'DELETE']);
  });
});

describe('insights, versions, progress, stats', () => {
  it('getRelatedItems / getLibraryVersions GET their paths', async () => {
    const fn = mockFetch([]);
    await lib.getRelatedItems('L1');
    expect(lastCall(fn).url).toBe('/api/library/L1/related');
    await lib.getLibraryVersions('L1');
    expect(lastCall(fn).url).toBe('/api/library/L1/versions');
  });

  it('saveLibraryProgress POSTs the payload', async () => {
    const fn = mockFetch204();
    await lib.saveLibraryProgress('L1', { progressPct: 50, lastPosition: { timestamp: 12 } });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/library/L1/progress');
    expect(init.body).toBe(JSON.stringify({ progressPct: 50, lastPosition: { timestamp: 12 } }));
  });

  it('getLibraryProgress GETs progress', async () => {
    const fn = mockFetch({ progressPct: 0, lastPosition: null });
    await lib.getLibraryProgress('L1');
    expect(lastCall(fn).url).toBe('/api/library/L1/progress');
  });

  it('getLibraryAccessLog appends the cursor when given', async () => {
    const fn = mockFetch({ rows: [] });
    await lib.getLibraryAccessLog('L1');
    expect(lastCall(fn).url).toBe('/api/library/L1/log');
    await lib.getLibraryAccessLog('L1', 'cur 1');
    expect(lastCall(fn).url).toBe('/api/library/L1/log?cursor=cur%201');
  });

  it('getLibraryStats GETs the stats path', async () => {
    const fn = mockFetch({ views: 0, downloads: 0, popularity: 0, daily: [] });
    await lib.getLibraryStats('L1');
    expect(lastCall(fn).url).toBe('/api/library/L1/stats');
  });
});

describe('AI metadata + link metadata', () => {
  it('suggestMetadata POSTs the input', async () => {
    const fn = mockFetch({ name: 'n', category: 'c', tags: [], summary: 's' });
    await lib.suggestMetadata({ filename: 'f.pdf', mime: 'application/pdf' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/library/suggest');
    expect(init.body).toBe(JSON.stringify({ filename: 'f.pdf', mime: 'application/pdf' }));
  });

  it('fetchLinkMetadata POSTs the url', async () => {
    const fn = mockFetch({ url: 'https://x', title: null, description: null, favicon: null, siteName: null });
    await lib.fetchLinkMetadata('https://x');
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/library/link-metadata');
    expect(init.body).toBe(JSON.stringify({ url: 'https://x' }));
  });
});

describe('offline read branches', () => {
  it('listLibrary (offline) reads + in-memory filters by type/status', async () => {
    selectBackendMock.mockReturnValue('offline');
    repoGetManyMock.mockResolvedValue([
      { id: '1', type: 'document', status: 'published' },
      { id: '2', type: 'image', status: 'draft' },
    ]);
    const out = await lib.listLibrary({ types: ['document'], statuses: ['published'] });
    expect(out.items).toHaveLength(1);
    expect(out.items[0]?.id).toBe('1');
    expect(out.total).toBe(1);
    expect(out.nextCursor).toBeNull();
  });

  it('getLibraryItem (offline) returns the cached row', async () => {
    selectBackendMock.mockReturnValue('offline');
    repoGetOneMock.mockResolvedValue({ id: 'L1' });
    await expect(lib.getLibraryItem('L1')).resolves.toEqual({ id: 'L1' });
  });

  it('getLibraryItem (offline) throws 404 when not cached', async () => {
    selectBackendMock.mockReturnValue('offline');
    repoGetOneMock.mockResolvedValue(null);
    await expect(lib.getLibraryItem('L1')).rejects.toMatchObject({ status: 404, code: 'not_found' });
  });
});

describe('error path (403 — no redirect side-effects)', () => {
  it('throws ApiError with the server code', async () => {
    mockFetch({ error: { code: 'forbidden' } }, 403);
    await expect(lib.getDownloadUrl('L1')).rejects.toMatchObject({ status: 403, code: 'forbidden' });
    expect(ApiError).toBeDefined();
  });
});
