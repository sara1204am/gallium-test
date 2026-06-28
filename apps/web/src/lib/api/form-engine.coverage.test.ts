// @vitest-environment jsdom
/**
 * `form-engine` API — coverage top-up for the wrappers NOT exercised by
 * `form-engine.test.ts`. Same harness: mock global `fetch` + `selectBackend`
 * (online) and assert method + URL (+ body) and the parsed result. Multi-call /
 * error tests use `mockImplementation` (the Response body is single-read) and a
 * 403 on the error path so no redirect side-effects fire. The offline branch of
 * `resolveForm` is driven through the mocked `getCachedFormDefinition` +
 * `repoGetMany`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const selectBackendMock = vi.fn(() => 'online');
const repoGetManyMock = vi.fn();
const getCachedFormDefinitionMock = vi.fn();

vi.mock('@/lib/data/selector', () => ({ selectBackend: () => selectBackendMock() }));
vi.mock('@/lib/data/repo-helpers', () => ({ repoGetMany: (...a: unknown[]) => repoGetManyMock(...a) }));
vi.mock('@/lib/db/offline-db', () => ({
  getCachedFormDefinition: (...a: unknown[]) => getCachedFormDefinitionMock(...a),
}));

import * as fe from './form-engine';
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
  document.cookie = 'ga10_csrf=csrf-token-xyz';
  selectBackendMock.mockReturnValue('online');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('service wrappers', () => {
  it('getService GETs the encoded id', async () => {
    const fn = mockFetch({ id: 's1' });
    await fe.getService('s 1');
    expect(lastCall(fn).url).toBe('/api/form-engine/services/s%201');
  });

  it('createService POSTs JSON + csrf', async () => {
    const fn = mockFetch({ id: 's1' });
    await fe.createService({ name: 'New' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/services');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ name: 'New' }));
    expect((init.headers as Record<string, string>)['x-csrf-token']).toBe('csrf-token-xyz');
  });

  it('updateService PUTs to the id', async () => {
    const fn = mockFetch({ id: 's1' });
    await fe.updateService('s1', { name: 'X' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/services/s1');
    expect(init.method).toBe('PUT');
  });

  it('deleteService DELETEs', async () => {
    const fn = mockFetch({ ok: true });
    await expect(fe.deleteService('s1')).resolves.toEqual({ ok: true });
    expect(lastCall(fn).init.method).toBe('DELETE');
  });

  it('getServiceForms GETs the forms list', async () => {
    const fn = mockFetch(['f1']);
    await expect(fe.getServiceForms('s1')).resolves.toEqual(['f1']);
    expect(lastCall(fn).url).toBe('/api/form-engine/services/s1/forms');
  });

  it('syncGeneralInfoForm POSTs an empty body', async () => {
    const fn = mockFetch({ ok: true, formId: 'f', created: true });
    await fe.syncGeneralInfoForm('c1');
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/components/c1/general-info-form/sync');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{}');
  });
});

describe('workbench form wrappers', () => {
  it('createWorkbenchForm POSTs (defaulting the body to {})', async () => {
    const fn = mockFetch({ id: 'w1' });
    await fe.createWorkbenchForm();
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/workbench-forms');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{}');
  });

  it('bulkDeleteWorkbenchForms DELETEs the collection', async () => {
    const fn = mockFetch({ ok: true, deleted: 3 });
    await expect(fe.bulkDeleteWorkbenchForms()).resolves.toEqual({ ok: true, deleted: 3 });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/workbench-forms');
    expect(init.method).toBe('DELETE');
  });

  it('getWorkbenchForm GETs the id', async () => {
    const fn = mockFetch({ id: 'w1' });
    await fe.getWorkbenchForm('w1');
    expect(lastCall(fn).url).toBe('/api/form-engine/workbench-forms/w1');
  });

  it('autosaveWorkbenchForm PUTs the partial body', async () => {
    const fn = mockFetch({ ok: true });
    await fe.autosaveWorkbenchForm('w1', { title: 'T', confidence: 0.5 });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/workbench-forms/w1');
    expect(init.method).toBe('PUT');
    expect(init.body).toBe(JSON.stringify({ title: 'T', confidence: 0.5 }));
  });

  it('deleteWorkbenchForm DELETEs the id', async () => {
    const fn = mockFetch({ ok: true });
    await fe.deleteWorkbenchForm('w1');
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual([
      '/api/form-engine/workbench-forms/w1',
      'DELETE',
    ]);
  });

  it('approveWorkbenchForm POSTs the approve stamp', async () => {
    const fn = mockFetch({ ok: true, formId: 'w1' });
    await fe.approveWorkbenchForm('w1');
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/workbench-forms/w1/approve');
    expect(init.body).toBe('{}');
  });
});

describe('versions + undo/redo', () => {
  it('listFormVersions GETs the versions path', async () => {
    const fn = mockFetch([]);
    await fe.listFormVersions('w1');
    expect(lastCall(fn).url).toBe('/api/form-engine/workbench-forms/w1/versions');
  });

  it('snapshotForm POSTs the notes/label body', async () => {
    const fn = mockFetch({ version: 2, formId: 'w1' });
    await fe.snapshotForm('w1', { notes: 'n' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/workbench-forms/w1/versions');
    expect(init.body).toBe(JSON.stringify({ notes: 'n' }));
  });

  it('restoreFormVersion POSTs to the version restore path', async () => {
    const fn = mockFetch({ version: 3, restoredFrom: 2, formId: 'w1' });
    await fe.restoreFormVersion('w1', 2);
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/workbench-forms/w1/versions/2/restore');
    expect(init.body).toBe('{}');
  });

  it('getUndoStatus GETs undo-status', async () => {
    const fn = mockFetch({ canUndo: true, canRedo: false });
    await fe.getUndoStatus('w1');
    expect(lastCall(fn).url).toBe('/api/form-engine/workbench-forms/w1/undo-status');
  });

  it('undoFormEdit / redoFormEdit POST their endpoints', async () => {
    const fn = mockFetch({ ok: true, undone: true, entry: null });
    await fe.undoFormEdit('w1');
    expect(lastCall(fn).url).toBe('/api/form-engine/workbench-forms/w1/undo');
    await fe.redoFormEdit('w1');
    expect(lastCall(fn).url).toBe('/api/form-engine/workbench-forms/w1/redo');
  });
});

describe('catalog wrappers', () => {
  it('listCatalogs appends componentId when given, omits otherwise', async () => {
    const fn = mockFetch([]);
    await fe.listCatalogs();
    expect(lastCall(fn).url).toBe('/api/form-engine/catalogs');
    await fe.listCatalogs('c1');
    expect(lastCall(fn).url).toBe('/api/form-engine/catalogs?componentId=c1');
  });

  it('getCatalog GETs the id', async () => {
    const fn = mockFetch({ id: 'cat1' });
    await fe.getCatalog('cat1');
    expect(lastCall(fn).url).toBe('/api/form-engine/catalogs/cat1');
  });

  it('createCatalog POSTs JSON + csrf', async () => {
    const fn = mockFetch({ id: 'cat1' });
    await fe.createCatalog({ name: 'C' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/catalogs');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['x-csrf-token']).toBe('csrf-token-xyz');
  });

  it('updateCatalog PUTs the id', async () => {
    const fn = mockFetch({ id: 'cat1' });
    await fe.updateCatalog('cat1', { name: 'X' });
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual([
      '/api/form-engine/catalogs/cat1',
      'PUT',
    ]);
  });

  it('deleteCatalog DELETEs the id', async () => {
    const fn = mockFetch({ ok: true });
    await fe.deleteCatalog('cat1');
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual([
      '/api/form-engine/catalogs/cat1',
      'DELETE',
    ]);
  });

  it('dedupCatalogs / promoteInlineLists POST their no-op endpoints', async () => {
    const fn = mockFetch({ ok: true });
    await fe.dedupCatalogs();
    expect(lastCall(fn).url).toBe('/api/form-engine/catalogs/dedup-exact');
    await fe.promoteInlineLists();
    expect(lastCall(fn).url).toBe('/api/form-engine/catalogs/promote-inline-lists');
  });
});

describe('templates + package + analytics', () => {
  it('createTemplate POSTs the input', async () => {
    const fn = mockFetch({ id: 't1', slug: 't' });
    await fe.createTemplate({ name: 'T', slug: 't' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/templates');
    expect(init.method).toBe('POST');
  });

  it('seedFromTemplate builds the seed query + componentId body', async () => {
    const fn = mockFetch({ workbenchFormId: 'w1' });
    await fe.seedFromTemplate('tmpl-1', { componentId: 'c1' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/templates?seed=1&templateId=tmpl-1');
    expect(init.body).toBe(JSON.stringify({ componentId: 'c1' }));
  });

  it('seedFromTemplate defaults componentId to null', async () => {
    const fn = mockFetch({ workbenchFormId: 'w1' });
    await fe.seedFromTemplate('tmpl-1');
    expect(lastCall(fn).init.body).toBe(JSON.stringify({ componentId: null }));
  });

  it('getPackage GETs the package endpoint', async () => {
    const fn = mockFetch({ package: {}, expressionIssues: [] });
    await fe.getPackage();
    expect(lastCall(fn).url).toBe('/api/form-engine/package');
  });

  it('getFormAnalytics GETs the analytics path', async () => {
    const fn = mockFetch({ formId: 'f1' });
    await fe.getFormAnalytics('f1');
    expect(lastCall(fn).url).toBe('/api/form-engine/analytics/f1');
  });
});

describe('draft + submit', () => {
  it('getDraft appends record query params', async () => {
    const fn = mockFetch({ id: null, values: null, savedAt: null });
    await fe.getDraft('f1', { recordId: 'r1', recordModel: 'beneficiary' });
    expect(lastCall(fn).url).toBe('/api/form-engine/draft/f1?recordId=r1&recordModel=beneficiary');
  });

  it('getDraft with no opts omits the query', async () => {
    const fn = mockFetch({ id: null, values: null, savedAt: null });
    await fe.getDraft('f1');
    expect(lastCall(fn).url).toBe('/api/form-engine/draft/f1');
  });

  it('saveDraft PATCHes the normalized body', async () => {
    const fn = mockFetch({ id: 'd1', savedAt: 'now' });
    await fe.saveDraft('f1', { values: { a: 1 } });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/draft/f1');
    expect(init.method).toBe('PATCH');
    expect(init.body).toBe(
      JSON.stringify({ values: { a: 1 }, recordId: null, recordModel: null }),
    );
  });

  it('submitForm POSTs the normalized submit body', async () => {
    const fn = mockFetch({ id: 's1', submittedAt: 'now', schemaVersion: 1 });
    await fe.submitForm({ formId: 'f1', values: { a: 1 } });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/submit');
    expect(init.body).toBe(
      JSON.stringify({ formId: 'f1', values: { a: 1 }, recordId: null, recordModel: null, turnstileToken: null }),
    );
  });
});

describe('files', () => {
  it('getFileMeta GETs the meta path', async () => {
    const fn = mockFetch({ key: 'k', name: 'n', size: 1, mime: 'text/plain' });
    await fe.getFileMeta('a/b');
    expect(lastCall(fn).url).toBe('/api/form-engine/files/a%2Fb/meta');
  });

  it('deleteFile DELETEs the file', async () => {
    const fn = mockFetch({ ok: true });
    await fe.deleteFile('a/b');
    expect([lastCall(fn).url, lastCall(fn).init.method]).toEqual([
      '/api/form-engine/files/a%2Fb',
      'DELETE',
    ]);
  });
});

describe('AI wrappers', () => {
  it('aiGenerateSchema POSTs to generate-schema', async () => {
    const fn = mockFetch({ fields: [] });
    await fe.aiGenerateSchema({ description: 'd', languages: ['en'] });
    expect(lastCall(fn).url).toBe('/api/form-engine/ai/generate-schema');
  });

  it('aiSuggestFields POSTs to suggest-fields', async () => {
    const fn = mockFetch({ suggestedCommonFields: [] });
    await fe.aiSuggestFields({ formFields: [], languages: ['en'] });
    expect(lastCall(fn).url).toBe('/api/form-engine/ai/suggest-fields');
  });

  it('aiImproveField POSTs to improve-field', async () => {
    const fn = mockFetch({ message: 'm' });
    await fe.aiImproveField({
      field: { key: 'k', label: 'L', type: 'text' },
      formFields: [],
      messages: [],
      languages: ['en'],
    });
    expect(lastCall(fn).url).toBe('/api/form-engine/ai/improve-field');
  });

  it('aiGenerateExpression POSTs to generate-expression', async () => {
    const fn = mockFetch({ expression: '${a}', explanation: 'e', confidence: 1 });
    await fe.aiGenerateExpression({
      description: 'd',
      expressionType: 'constraint',
      targetField: { key: 'k', label: 'L', type: 'text' },
      otherFields: [],
    });
    expect(lastCall(fn).url).toBe('/api/form-engine/ai/generate-expression');
  });

  it('aiGenerateConstraintMessage POSTs to generate-constraint-message', async () => {
    const fn = mockFetch({ en: 'msg' });
    await fe.aiGenerateConstraintMessage({
      constraint: '${a} > 0',
      field: { key: 'k', label: 'L', type: 'integer' },
      languages: ['en'],
    });
    expect(lastCall(fn).url).toBe('/api/form-engine/ai/generate-constraint-message');
  });

  it('aiCatalogReview POSTs the catalogId', async () => {
    const fn = mockFetch({ editableRecommendation: true });
    await fe.aiCatalogReview('cat1');
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/ai/catalog-review');
    expect(init.body).toBe(JSON.stringify({ catalogId: 'cat1' }));
  });

  it('aiAnalyze POSTs the workbenchFormId', async () => {
    const fn = mockFetch({ jobId: 'j1', workbenchFormId: 'w1' });
    await fe.aiAnalyze('w1');
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/ai/analyze');
    expect(init.body).toBe(JSON.stringify({ workbenchFormId: 'w1' }));
  });

  it('aiTranslateSchema POSTs the input', async () => {
    const fn = mockFetch({ jobId: 'j1', workbenchFormId: 'w1', targetLanguages: ['es'] });
    await fe.aiTranslateSchema({ workbenchFormId: 'w1', targetLanguages: ['es'] });
    expect(lastCall(fn).url).toBe('/api/form-engine/ai/translate');
  });

  it('getAICapabilities GETs the capabilities map', async () => {
    const fn = mockFetch({ capabilities: {} });
    await fe.getAICapabilities();
    expect(lastCall(fn).url).toBe('/api/ai/capabilities');
  });
});

describe('responses + amendments + export', () => {
  it('listFormResponses builds the limit/offset query', async () => {
    const fn = mockFetch({ items: [], total: 0 });
    await fe.listFormResponses('f1', { limit: 10, offset: 20 });
    const { url } = lastCall(fn);
    expect(url).toContain('/api/form-engine/workbench-forms/f1/responses?');
    expect(url).toContain('limit=10');
    expect(url).toContain('offset=20');
  });

  it('listFormResponses omits the query with no opts', async () => {
    const fn = mockFetch({ items: [], total: 0 });
    await fe.listFormResponses('f1');
    expect(lastCall(fn).url).toBe('/api/form-engine/workbench-forms/f1/responses');
  });

  it('listResponseAmendments GETs the amendments path', async () => {
    const fn = mockFetch({ amendments: [] });
    await fe.listResponseAmendments('r1');
    expect(lastCall(fn).url).toBe('/api/form-engine/responses/r1/amendments');
  });

  it('createResponseAmendment POSTs the new values', async () => {
    const fn = mockFetch({ amendmentId: 'a1', version: 2, changedFields: ['x'] });
    await fe.createResponseAmendment('r1', { newValues: { x: 1 }, reason: 'fix' });
    const { url, init } = lastCall(fn);
    expect(url).toBe('/api/form-engine/responses/r1/amendments');
    expect(init.body).toBe(JSON.stringify({ newValues: { x: 1 }, reason: 'fix' }));
  });

  it('exportFormResponses POSTs the format + filters', async () => {
    const fn = mockFetch({ sync: true, rowCount: 5 });
    await fe.exportFormResponses('f1', { format: 'csv' });
    expect(lastCall(fn).url).toBe('/api/form-engine/workbench-forms/f1/responses/export');
  });

  it('getExportJobDownload GETs the job download', async () => {
    const fn = mockFetch({ downloadUrl: null });
    await fe.getExportJobDownload('j1');
    expect(lastCall(fn).url).toBe('/api/form-engine/export-jobs/j1/download');
  });
});

describe('offline read paths', () => {
  it('getCachedFormEngineI18n folds rows into a locale→key→value map', async () => {
    repoGetManyMock.mockResolvedValue([
      { id: '1', formId: 'f1', locale: 'en', key: 'a', value: 'A' },
      { id: '2', formId: 'f1', locale: 'en', key: 'b', value: 'B' },
      { id: '3', formId: 'f1', locale: 'es', key: 'a', value: 'Á' },
    ]);
    const out = await fe.getCachedFormEngineI18n('f1');
    expect(out).toEqual({ en: { a: 'A', b: 'B' }, es: { a: 'Á' } });
    expect(repoGetManyMock).toHaveBeenCalledWith('formEngineTranslation', { where: { formId: 'f1' } });
  });

  it('resolveForm (offline) reads the cached definition + i18n', async () => {
    selectBackendMock.mockReturnValue('offline');
    getCachedFormDefinitionMock.mockResolvedValue({
      definition: {
        formId: 'f1',
        version: 4,
        schema: { code: 'slug', fields: [{ key: 'a' }] },
      },
    });
    repoGetManyMock.mockResolvedValue([
      { id: '1', formId: 'f1', locale: 'en', key: 'a', value: 'A' },
    ]);
    const out = await fe.resolveForm('f1');
    expect(out).toEqual({
      formId: 'f1',
      slug: 'slug',
      version: 4,
      schema: [{ key: 'a' }],
      catalogs: {},
      columns: [],
      i18n: { en: { a: 'A' } },
      initialValues: null,
    });
  });

  it('resolveForm (offline) throws 404 when the form is not cached', async () => {
    selectBackendMock.mockReturnValue('offline');
    getCachedFormDefinitionMock.mockResolvedValue(null);
    await expect(fe.resolveForm('missing')).rejects.toMatchObject({ status: 404, code: 'not_found' });
  });
});

describe('error path (403 — no redirect side-effects)', () => {
  it('throws ApiError with the server code + details', async () => {
    mockFetch({ error: { code: 'forbidden', details: { reason: 'x' } } }, 403);
    await expect(fe.getService('s1')).rejects.toMatchObject({ status: 403, code: 'forbidden' });
    expect(ApiError).toBeDefined();
  });
});
