// @vitest-environment jsdom
/**
 * `system-settings` — wrappers for /api/admin/system-settings/*. Reads/PUTs go
 * through the shared `call()`; `uploadAsset` uses raw fetch + FormData (no JSON
 * content-type) and throws ApiError on non-OK. We assert verb+url(+body) and errors.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchAllSettings,
  putSection,
  uploadAsset,
  deleteAsset,
  ApiError,
} from './system-settings';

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
  document.cookie = 'ga10_csrf=ss-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('settings', () => {
  it('fetchAllSettings GETs the root', async () => {
    await fetchAllSettings();
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/system-settings', 'GET']);
  });

  it('putSection PUTs the named section with csrf + body', async () => {
    await putSection('branding', { platformName: 'X' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/system-settings/branding', 'PUT']);
    expect(headers()['x-csrf-token']).toBe('ss-csrf');
    expect(JSON.parse(lastInit().body as string)).toEqual({ platformName: 'X' });
  });

  it('deleteAsset DELETEs with the key query', async () => {
    await deleteAsset('logos/a b.png');
    expect(lastUrl()).toBe('/api/admin/system-settings/upload?key=logos%2Fa%20b.png');
    expect(lastInit().method).toBe('DELETE');
  });
});

describe('uploadAsset (multipart)', () => {
  it('POSTs FormData without a JSON content-type', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ key: 'k1' })));
    const file = new File(['x'], 'logo.png', { type: 'image/png' });
    const r = await uploadAsset('logoH', file);
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/system-settings/upload', 'POST']);
    expect(lastInit().body).toBeInstanceOf(FormData);
    expect(headers()['content-type']).toBeUndefined();
    expect(headers()['x-csrf-token']).toBe('ss-csrf');
    expect(r).toEqual({ key: 'k1' });
  });

  it('throws ApiError when the upload fails', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'too_large' } }, 413)));
    const file = new File(['x'], 'logo.png', { type: 'image/png' });
    await expect(uploadAsset('logoH', file)).rejects.toMatchObject({ status: 413, code: 'too_large' });
  });
});

describe('error path', () => {
  it('throws ApiError on non-OK', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'forbidden' } }, 403)));
    await expect(fetchAllSettings()).rejects.toBeInstanceOf(ApiError);
    await expect(fetchAllSettings()).rejects.toMatchObject({ status: 403, code: 'forbidden' });
  });
});
