// @vitest-environment jsdom
/**
 * `form-engine` API — thin fetch-wrappers over `/api/form-engine/*`.
 *
 * The module owns a private `call()` that hits global `fetch` directly, adds
 * `credentials: 'include'`, a JSON content-type for non-FormData bodies, and an
 * `x-csrf-token` header (from the `ga10_csrf` cookie) on `{ csrf: true }` calls.
 * We mock `fetch` at that boundary and assert method + URL (+ body/headers) and
 * that the parsed JSON is returned. `resolveForm` is exercised on its online
 * path (selectBackend → 'online').
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/data/selector', () => ({ selectBackend: () => 'online' }));
vi.mock('@/lib/data/repo-helpers', () => ({ repoGetMany: vi.fn() }));
vi.mock('@/lib/db/offline-db', () => ({ getCachedFormDefinition: vi.fn() }));

import * as fe from './form-engine';
import { ApiError } from './client';

type FetchMock = ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, init: { status?: number } = {}): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'content-type': 'application/json' },
  });
}

function mockFetchOnce(body: unknown, init?: { status?: number }): FetchMock {
  const fn = vi.fn(() => Promise.resolve(jsonResponse(body, init)));
  vi.stubGlobal('fetch', fn);
  return fn;
}

function lastCall(fn: FetchMock): { url: string; init: RequestInit } {
  const [url, init] = fn.mock.calls.at(-1) as [string, RequestInit];
  return { url, init: init ?? {} };
}

beforeEach(() => {
  document.cookie = 'ga10_csrf=csrf-token-xyz';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('GET wrappers', () => {
  it('getProjectOverview hits the project endpoint and returns parsed body', async () => {
    const payload = { project: { id: 'p1' }, components: [] };
    const fetchMock = mockFetchOnce(payload);
    await expect(fe.getProjectOverview()).resolves.toEqual(payload);
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/form-engine/project');
    expect(init.method).toBeUndefined();
    expect((init as RequestInit & { credentials?: string }).credentials).toBe('include');
  });

  it('getComponent encodes the id into the path', async () => {
    const fetchMock = mockFetchOnce({ id: 'a/b' });
    await fe.getComponent('a/b');
    expect(lastCall(fetchMock).url).toBe('/api/form-engine/components/a%2Fb');
  });

  it('listServices appends the componentId query when given', async () => {
    const fetchMock = mockFetchOnce([]);
    await fe.listServices('comp-1');
    expect(lastCall(fetchMock).url).toBe('/api/form-engine/services?componentId=comp-1');
  });

  it('listServices omits the query when no componentId', async () => {
    const fetchMock = mockFetchOnce([]);
    await fe.listServices();
    expect(lastCall(fetchMock).url).toBe('/api/form-engine/services');
  });

  it('listWorkbenchForms builds a multi-param query', async () => {
    const fetchMock = mockFetchOnce([]);
    await fe.listWorkbenchForms({ componentId: 'c1', serviceId: 's1' });
    expect(lastCall(fetchMock).url).toBe(
      '/api/form-engine/workbench-forms?componentId=c1&serviceId=s1',
    );
  });

  it('listTemplates unwraps the { items } envelope', async () => {
    const items = [{ id: 't1', name: 'T', slug: 't', description: null, category: null, fieldCount: 0 }];
    mockFetchOnce({ items });
    await expect(fe.listTemplates()).resolves.toEqual(items);
  });
});

describe('mutating wrappers (CSRF + JSON body)', () => {
  it('createComponent POSTs JSON with the csrf header', async () => {
    const fetchMock = mockFetchOnce({ id: 'new' });
    await fe.createComponent({ name: 'Hello' });
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/form-engine/components');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ name: 'Hello' }));
    const headers = init.headers as Record<string, string>;
    expect(headers['content-type']).toBe('application/json');
    expect(headers['x-csrf-token']).toBe('csrf-token-xyz');
  });

  it('updateComponent PUTs to the encoded id', async () => {
    const fetchMock = mockFetchOnce({ id: 'x' });
    await fe.updateComponent('x', { name: 'Y' });
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/form-engine/components/x');
    expect(init.method).toBe('PUT');
  });

  it('deleteComponent DELETEs and returns { ok }', async () => {
    const fetchMock = mockFetchOnce({ ok: true });
    await expect(fe.deleteComponent('x')).resolves.toEqual({ ok: true });
    expect(lastCall(fetchMock).init.method).toBe('DELETE');
  });

  it('setServiceForms wraps the id list in the body', async () => {
    const fetchMock = mockFetchOnce({ ok: true });
    await fe.setServiceForms('s1', ['f1', 'f2']);
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/form-engine/services/s1/forms');
    expect(init.body).toBe(JSON.stringify({ formIds: ['f1', 'f2'] }));
  });

  it('publishPackage POSTs the apply mode body', async () => {
    const fetchMock = mockFetchOnce({ packageVersion: 'v1' });
    await fe.publishPackage();
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/form-engine/publish');
    expect(init.body).toBe(JSON.stringify({ mode: 'apply' }));
  });

  it('aiTranslateText POSTs the payload to the ai endpoint', async () => {
    const fetchMock = mockFetchOnce({ es: 'hola' });
    const out = await fe.aiTranslateText({
      text: 'hi',
      sourceLanguage: 'en',
      targetLanguages: ['es'],
    });
    expect(out).toEqual({ es: 'hola' });
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/form-engine/ai/translate-text');
    expect(init.method).toBe('POST');
  });
});

describe('FormData upload skips the JSON content-type', () => {
  it('uploadFile sends multipart FormData without a json content-type', async () => {
    const fetchMock = mockFetchOnce({ key: 'k', name: 'f', size: 1, mime: 'text/plain', etag: 'e', workbenchForm: {} });
    const file = new File(['x'], 'f.txt', { type: 'text/plain' });
    await fe.uploadFile(file);
    const { init } = lastCall(fetchMock);
    expect(init.body).toBeInstanceOf(FormData);
    const headers = init.headers as Record<string, string>;
    expect(headers['content-type']).toBeUndefined();
    expect(headers['x-csrf-token']).toBe('csrf-token-xyz');
  });
});

describe('resolveForm (online path)', () => {
  it('GETs the resolve endpoint with record query params', async () => {
    const payload = {
      formId: 'f1', slug: 's', version: 1, schema: [], catalogs: {}, columns: [], i18n: {}, initialValues: null,
    };
    const fetchMock = mockFetchOnce(payload);
    await expect(
      fe.resolveForm('f1', { recordId: 'r1', recordModel: 'beneficiary' }),
    ).resolves.toEqual(payload);
    expect(lastCall(fetchMock).url).toBe(
      '/api/form-engine/resolve/f1?recordId=r1&recordModel=beneficiary',
    );
  });
});

describe('URL helpers (no fetch)', () => {
  it('fileDownloadUrl / exportDevKitUrl encode the key', () => {
    expect(fe.fileDownloadUrl('a/b')).toBe('/api/form-engine/files/a%2Fb');
    expect(fe.exportDevKitUrl('w 1')).toBe('/api/form-engine/export-dev-kit/w%201');
  });
});

describe('error path', () => {
  it('throws ApiError with the server error code on a non-2xx response', async () => {
    mockFetchOnce({ error: { code: 'forbidden', details: { reason: 'x' } } }, { status: 403 });
    await expect(fe.getProjectOverview()).rejects.toMatchObject({
      status: 403,
      code: 'forbidden',
    });
    await expect(fe.getProjectOverview()).rejects.toBeInstanceOf(ApiError);
  });

  it('falls back to http_error when no error code is present', async () => {
    mockFetchOnce({}, { status: 500 });
    await expect(fe.listComponents()).rejects.toMatchObject({ status: 500, code: 'http_error' });
  });
});
