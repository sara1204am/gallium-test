// @vitest-environment jsdom
/**
 * `dms` — client wrappers for /api/dms/*. Covers the list-fetcher envelope
 * re-map, the CSRF mutations, and the 3-step (init → PUT → confirm) uploads.
 * `createListFetcher` reads `selectBackend`, so we force the online path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/data/selector', () => ({ selectBackend: () => 'online' }));

import {
  listDocuments,
  bulkDeleteDocuments,
  getDownload,
  fetchSummary,
  getDocument,
  deleteDocument,
  restoreDocument,
  initUpload,
  confirmUpload,
  updateDocument,
  listVersions,
  getVersionDownload,
  initVersionUpload,
  confirmVersionUpload,
  uploadFile,
  uploadNewVersion,
} from './dms';
import { ApiError } from './auth';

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
  document.cookie = 'ga10_csrf=dms-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('reads', () => {
  it('listDocuments re-maps the rows envelope to items', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ rows: [{ id: 'd1' }], total: 1, nextCursor: 'n1' }));
    const out = await listDocuments({ category: 'legal' });
    expect(out).toEqual({ items: [{ id: 'd1' }], total: 1, nextCursor: 'n1' });
    expect(lastUrl()).toContain('/api/dms?category=legal');
  });

  it('getDownload / getDocument / fetchSummary / listVersions GET their paths', async () => {
    await getDownload('d 1');
    expect(lastUrl()).toBe('/api/dms/d%201/download');
    await getDocument('d1');
    expect(lastUrl()).toBe('/api/dms/d1');
    await fetchSummary();
    expect(lastUrl()).toBe('/api/dms/summary');
    await listVersions('d1');
    expect(lastUrl()).toBe('/api/dms/d1/versions');
    await getVersionDownload('d1', 'v1');
    expect(lastUrl()).toBe('/api/dms/d1/versions/v1/download');
  });
});

describe('csrf mutations', () => {
  it('bulkDeleteDocuments POSTs /bulk with action+ids and csrf', async () => {
    await bulkDeleteDocuments(['a', 'b']);
    expect(lastUrl()).toBe('/api/dms/bulk');
    expect(lastInit().method).toBe('POST');
    expect(headers()['x-csrf-token']).toBe('dms-csrf');
    expect(JSON.parse(lastInit().body as string)).toEqual({ action: 'delete', ids: ['a', 'b'] });
  });

  it('deleteDocument / restoreDocument / updateDocument / initUpload / confirmUpload', async () => {
    await deleteDocument('d1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/dms/d1', 'DELETE']);

    await restoreDocument('d1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/dms/d1/restore', 'POST']);

    await updateDocument('d1', { name: 'new' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/dms/d1', 'PATCH']);

    await initUpload({ name: 'n', fileName: 'f', fileMime: 'text/plain', fileSize: 1 });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/dms', 'POST']);

    await confirmUpload('d1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/dms/d1/confirm', 'POST']);
  });
});

describe('uploadFile — 3-step flow', () => {
  it('init → PUT to MinIO → confirm', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/dms') {
        return Promise.resolve(
          jsonResponse({ id: 'doc1', uploadUrl: 'https://minio/put', requiredHeaders: { 'x-h': '1' } }),
        );
      }
      if (url === 'https://minio/put') return Promise.resolve(new Response(null, { status: 200 }));
      return Promise.resolve(jsonResponse({ id: 'doc1', status: 'uploaded' }));
    });
    const file = new File(['hi'], 'note.txt', { type: 'text/plain' });
    const out = await uploadFile(file, { name: 'Note' });
    expect(out).toEqual({ id: 'doc1', status: 'uploaded' });
    const putCall = fetchMock.mock.calls.find((c) => String(c[0]) === 'https://minio/put')!;
    expect((putCall[1] as RequestInit).method).toBe('PUT');
    expect((putCall[1] as RequestInit).headers).toEqual({ 'x-h': '1' });
  });

  it('throws upload_put_failed when the MinIO PUT fails', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/dms') {
        return Promise.resolve(jsonResponse({ id: 'doc1', uploadUrl: 'https://minio/put', requiredHeaders: {} }));
      }
      return Promise.resolve(new Response('denied', { status: 403 }));
    });
    const file = new File(['hi'], 'note.txt', { type: 'text/plain' });
    await expect(uploadFile(file, { name: 'Note' })).rejects.toMatchObject({ code: 'upload_put_failed' });
  });
});

describe('uploadNewVersion — version 3-step flow', () => {
  it('init version → PUT → confirm', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/dms/d1/versions') {
        return Promise.resolve(
          jsonResponse({ versionId: 'v2', version: 2, uploadUrl: 'https://minio/v', requiredHeaders: {} }),
        );
      }
      if (url === 'https://minio/v') return Promise.resolve(new Response(null, { status: 200 }));
      return Promise.resolve(jsonResponse({ id: 'd1', version: 2, scanStatus: 'CLEAN' }));
    });
    const file = new File(['x'], 'v2.txt', { type: 'text/plain' });
    const out = await uploadNewVersion('d1', file);
    expect(out).toEqual({ id: 'd1', version: 2, scanStatus: 'CLEAN' });
  });

  it('confirmVersionUpload + initVersionUpload route to the version paths', async () => {
    await initVersionUpload('d1', { fileName: 'f', fileMime: 'text/plain', fileSize: 1 });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/dms/d1/versions', 'POST']);
    await confirmVersionUpload('d1', 'v1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/dms/d1/versions/v1/confirm', 'POST']);
  });
});

describe('error path', () => {
  it('throws ApiError with the envelope details', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse({ error: { code: 'forbidden', details: { x: 1 } } }, 403)),
    );
    await expect(getDocument('d1')).rejects.toBeInstanceOf(ApiError);
    await expect(getDocument('d1')).rejects.toMatchObject({ status: 403, code: 'forbidden', details: { x: 1 } });
  });
});
