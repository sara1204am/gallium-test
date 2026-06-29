// @vitest-environment jsdom
/**
 * `translations` API — coverage top-up for the wrappers NOT exercised by
 * `translations.test.ts`. Same harness: mock global `fetch` + `selectBackend`
 * (online) and assert method + URL (+ body/query). The offline read branches
 * drive `repoGetMany` / `repoGetOne`; the FormData/blob endpoints assert the
 * multipart body + content-disposition filename. Error tests use a 403.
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

import * as tr from './translations';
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
  document.cookie = 'ga10_csrf=csrf-abc';
  selectBackendMock.mockReturnValue('online');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('languages', () => {
  it('listLanguages GETs the languages path', async () => {
    const fn = mockFetch({ languages: [] });
    await tr.listLanguages();
    expect(lastCall(fn).url).toBe('/api/translations/languages');
  });

  it('addLanguage POSTs the body', async () => {
    const fn = mockFetch({ id: 'l1' });
    await tr.addLanguage({ code: 'es', name: 'Español' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/translations/languages');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ code: 'es', name: 'Español' }));
  });

  it('patchLanguage PATCHes the id', async () => {
    const fn = mockFetch({ id: 'l1' });
    await tr.patchLanguage('l1', { isActive: false });
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual([
      '/api/translations/languages/l1',
      'PATCH',
    ]);
  });

  it('deleteLanguage DELETEs the id', async () => {
    const fn = mockFetch({ ok: true });
    await tr.deleteLanguage('l1');
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual([
      '/api/translations/languages/l1',
      'DELETE',
    ]);
  });
});

describe('versions', () => {
  it('listVersions / getVersionDiff GET their paths', async () => {
    const fn = mockFetch({ versions: [] });
    await tr.listVersions();
    expect(lastCall(fn).url).toBe('/api/translations/versions');
    await tr.getVersionDiff();
    expect(lastCall(fn).url).toBe('/api/translations/versions/diff');
  });

  it('publishVersion POSTs (default body)', async () => {
    const fn = mockFetch({ id: 'v1', versionNumber: 2 });
    await tr.publishVersion();
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/translations/versions/publish');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({}));
  });

  it('restoreVersion / retryVersionSync POST their id paths', async () => {
    const fn = mockFetch({ ok: true });
    await tr.restoreVersion('v1');
    expect(lastCall(fn).url).toBe('/api/translations/versions/v1/restore');
    await tr.retryVersionSync('v1');
    expect(lastCall(fn).url).toBe('/api/translations/versions/v1/retry-sync');
  });
});

describe('history', () => {
  it('listHistory folds the query', async () => {
    const fn = mockFetch({ rows: [], total: 0, page: 1, pageSize: 50 });
    await tr.listHistory({ page: 2, keyId: 'k1' });
    const { url } = lastCall(fn);
    expect(url).toContain('/api/translations/history?');
    expect(url).toContain('page=2');
    expect(url).toContain('keyId=k1');
  });

  it('revertHistory POSTs the id revert', async () => {
    const fn = mockFetch({ ok: true });
    await tr.revertHistory('h1');
    expect(lastCall(fn).url).toBe('/api/translations/history/h1/revert');
  });
});

describe('import / export / sync', () => {
  it('importAnalyze POSTs FormData with the csrf header (no json content-type)', async () => {
    const fn = mockFetch({ files: [], newKeys: [], modified: [], unchanged: 0, possibleDuplicates: [] });
    await tr.importAnalyze([new File(['{}'], 'es.json', { type: 'application/json' })]);
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/translations/import');
    expect(init.method).toBe('POST');
    expect(init.body).toBeInstanceOf(FormData);
    const headers = init.headers as Record<string, string>;
    expect(headers['x-csrf-token']).toBe('csrf-abc');
    expect(headers['content-type']).toBeUndefined();
  });

  it('importAnalyze throws ApiError on a non-OK response', async () => {
    mockFetch({ error: { code: 'invalid' } }, 400);
    await expect(tr.importAnalyze([])).rejects.toMatchObject({ status: 400, code: 'invalid' });
  });

  it('importConfirm POSTs the body', async () => {
    const fn = mockFetch({ keysCreated: 1, valuesWritten: 2 });
    await tr.importConfirm({ files: [{ lang: 'es', json: {} }], apply: { newKeys: true, modified: false } });
    expect(lastCall(fn).url).toBe('/api/translations/import/confirm');
  });

  it('downloadExport returns the blob + filename from content-disposition', async () => {
    const fn = vi.fn(() =>
      Promise.resolve(
        new Response('{"a":1}', {
          status: 200,
          headers: { 'content-disposition': 'attachment; filename="export.json"' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fn);
    const out = await tr.downloadExport({ status: 'published', format: 'single' });
    expect(out.filename).toBe('export.json');
    await expect(out.blob.text()).resolves.toBe('{"a":1}');
    const { url } = lastCall(fn);
    expect(url.startsWith('/api/translations/export?')).toBe(true);
    expect(url).toContain('status=published');
  });

  it('downloadExport throws export_failed on a non-OK response', async () => {
    const fn = vi.fn(() => Promise.resolve(new Response('nope', { status: 500 })));
    vi.stubGlobal('fetch', fn);
    await expect(tr.downloadExport({})).rejects.toMatchObject({ status: 500, code: 'export_failed' });
  });

  it('reloadFromSource POSTs the sync endpoint', async () => {
    const fn = mockFetch({ newKeys: 0, draftedValues: 0, orphaned: 0, unorphaned: 0, skipped: 0 });
    await tr.reloadFromSource();
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual(['/api/translations/sync', 'POST']);
  });
});

describe('settings', () => {
  it('getSettings GETs, updateSettings PATCHes', async () => {
    const fn = mockFetch({ id: 's1' });
    await tr.getSettings();
    expect(lastCall(fn).url).toBe('/api/translations/settings');
    await tr.updateSettings({ aiModel: 'm' });
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual([
      '/api/translations/settings',
      'PATCH',
    ]);
  });

  it('rerunBootstrap POSTs the rerun-bootstrap endpoint', async () => {
    const fn = mockFetch({ languages: 1, keys: 1, values: 1, versionId: 'v', reset: true });
    await tr.rerunBootstrap();
    expect(lastCall(fn).url).toBe('/api/translations/settings/rerun-bootstrap');
  });
});

describe('AI sync + job dispatchers', () => {
  it('aiGenerateOne dispatches through /ai/sync with the capability', async () => {
    const fn = mockFetch({ translation: 'x', confidence: 1, notes: '', model: 'm' });
    await tr.aiGenerateOne({ keyId: 'k', targetLang: 'es' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/translations/ai/sync');
    expect(init.body).toBe(JSON.stringify({ capability: 'generate-one', payload: { keyId: 'k', targetLang: 'es' } }));
  });

  it('aiSuggest / aiSuggestDescription / aiSuggestNamespace / aiExplainKey all hit /ai/sync', async () => {
    const fn = mockFetch({ ok: true });
    await tr.aiSuggest({ keyId: 'k', targetLang: 'es' });
    await tr.aiSuggestDescription({ keyPath: 'a.b', value: 'v' });
    await tr.aiSuggestNamespace({ keyPath: 'a.b', value: 'v' });
    await tr.aiExplainKey('k1');
    expect(fn.mock.calls.every(([u]) => u === '/api/translations/ai/sync')).toBe(true);
    expect(lastCall(fn).init.body).toBe(JSON.stringify({ capability: 'explain-key', payload: { keyId: 'k1' } }));
  });

  it('aiCheckLengths dispatches through /ai/sync', async () => {
    const fn = mockFetch({ issues: [], totalAnalyzed: 0 });
    await tr.aiCheckLengths();
    expect(lastCall(fn).url).toBe('/api/translations/ai/sync');
  });

  it('aiGenerateBatch / aiCheckPlaceholders / aiCheckTone / aiRunAllChecks hit /ai/jobs', async () => {
    const fn = mockFetch({ batchId: 'b', jobId: 'j', count: 1 });
    await tr.aiGenerateBatch({ keyIds: ['k'], targetLangs: ['es'] });
    expect(lastCall(fn).init.body).toBe(JSON.stringify({ kind: 'generate-batch', keyIds: ['k'], targetLangs: ['es'] }));
    await tr.aiCheckPlaceholders();
    expect(lastCall(fn).init.body).toBe(JSON.stringify({ kind: 'check-placeholders' }));
    await tr.aiCheckTone('es');
    expect(lastCall(fn).init.body).toBe(JSON.stringify({ kind: 'check-tone', lang: 'es' }));
    await tr.aiRunAllChecks();
    expect(fn.mock.calls.every(([u]) => u === '/api/translations/ai/jobs')).toBe(true);
  });

  it('getToneResult / aiGetConfig / aiGetJob / aiGetBulkReview GET their paths', async () => {
    const fn = mockFetch({ tone: null });
    await tr.getToneResult('es');
    expect(lastCall(fn).url).toBe('/api/translations/ai/check-tone/es');
    await tr.aiGetConfig();
    expect(lastCall(fn).url).toBe('/api/translations/ai/config');
    await tr.aiGetJob('j1');
    expect(lastCall(fn).url).toBe('/api/translations/ai/jobs/j1');
    await tr.aiGetBulkReview('b1');
    expect(lastCall(fn).url).toBe('/api/translations/ai/batches/b1?kind=bulk-review');
  });
});

describe('docs', () => {
  it('listTranslationDocs GETs the docs path', async () => {
    const fn = mockFetch({ docs: [] });
    await tr.listTranslationDocs();
    expect(lastCall(fn).url).toBe('/api/translations/docs');
  });
});

describe('offline read branches', () => {
  it('listKeys (offline) reads from the cache', async () => {
    selectBackendMock.mockReturnValue('offline');
    repoGetManyMock.mockResolvedValue([{ id: 'k1' }, { id: 'k2' }]);
    const out = await tr.listKeys({ namespace: 'common', search: 'foo' });
    expect(out.total).toBe(2);
    expect(out.keys).toHaveLength(2);
    expect(repoGetManyMock).toHaveBeenCalledWith('translationKey', {
      where: { namespace: 'common' },
      search: 'foo',
    });
  });

  it('getKey (offline) returns the cached row, or throws 404', async () => {
    selectBackendMock.mockReturnValue('offline');
    repoGetOneMock.mockResolvedValueOnce({ id: 'k1' });
    await expect(tr.getKey('k1')).resolves.toEqual({ id: 'k1' });
    repoGetOneMock.mockResolvedValueOnce(null);
    await expect(tr.getKey('missing')).rejects.toMatchObject({ status: 404, code: 'not_found' });
  });
});

describe('error path (403 — no redirect side-effects)', () => {
  it('throws ApiError with the server code', async () => {
    mockFetch({ error: { code: 'forbidden' } }, 403);
    await expect(tr.listLanguages()).rejects.toMatchObject({ status: 403, code: 'forbidden' });
    expect(ApiError).toBeDefined();
  });
});
