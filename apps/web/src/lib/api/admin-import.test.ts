// @vitest-environment jsdom
/**
 * `admin-import` — fetch wrappers for the data-import wizard. Asserts the
 * querystring builders, the FormData multipart upload, CSRF mutations, the
 * 204→undefined short-circuit, and the typed error paths.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listTables,
  listBatches,
  getBatch,
  getBatchDiff,
  uploadBatch,
  validateBatch,
  confirmBatch,
  rollbackBatch,
  getQualityReport,
  explainErrors,
  listTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  getAiUsage,
  sampleCsvUrl,
  sampleMultiCsvUrl,
  ApiError,
} from './admin-import';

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
  document.cookie = 'ga10_csrf=imp-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('reads + querystrings', () => {
  it('listTables GETs /tables', async () => {
    await listTables();
    expect(lastUrl()).toBe('/api/admin/import/tables');
  });

  it('listBatches drops empty filters and keeps set ones', async () => {
    await listBatches();
    expect(lastUrl()).toBe('/api/admin/import/history');
    await listBatches({ entityType: 'beneficiary', limit: 50 });
    const url = lastUrl();
    expect(url).toContain('/api/admin/import/history?');
    expect(url).toContain('entityType=beneficiary');
    expect(url).toContain('limit=50');
  });

  it('getBatch encodes the id and includes opts', async () => {
    await getBatch('b/1', { include: 'rows', limit: 20 });
    const url = lastUrl();
    expect(url).toContain('/api/admin/import/history/b%2F1?');
    expect(url).toContain('include=rows');
    expect(url).toContain('limit=20');
  });

  it('getBatchDiff toggles recompute=true only when truthy', async () => {
    await getBatchDiff('b1', { recompute: true, cursor: 'c1' });
    const url = lastUrl();
    expect(url).toContain('/api/admin/import/b1/diff?');
    expect(url).toContain('recompute=true');
    expect(url).toContain('cursor=c1');
  });

  it('getAiUsage defaults days=30, appends officeId', async () => {
    await getAiUsage();
    expect(lastUrl()).toContain('days=30');
    await getAiUsage(7, 'off1');
    expect(lastUrl()).toContain('days=7');
    expect(lastUrl()).toContain('officeId=off1');
  });

  it('sample URL builders are pure', () => {
    expect(sampleCsvUrl('a b')).toBe('/api/admin/import/sample/a%20b');
    expect(sampleMultiCsvUrl('p', 'c')).toBe('/api/admin/import/sample/p?childEntityType=c');
  });
});

describe('uploadBatch (multipart)', () => {
  it('POSTs FormData with the csrf header and the appended fields', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ batchId: 'b1', columns: [] }));
    const file = new File(['col\nval'], 'data.csv', { type: 'text/csv' });
    const out = await uploadBatch({ file, entityType: 'beneficiary', officeId: 'off1' });
    expect(out.batchId).toBe('b1');
    expect(lastUrl()).toBe('/api/admin/import');
    const init = lastInit();
    expect(init.method).toBe('POST');
    expect(headers()['x-csrf-token']).toBe('imp-csrf');
    expect(init.body).toBeInstanceOf(FormData);
    const form = init.body as FormData;
    expect(form.get('entityType')).toBe('beneficiary');
    expect(form.get('officeId')).toBe('off1');
    expect(form.get('file')).toBeInstanceOf(File);
  });

  it('throws ApiError on a failed upload', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { code: 'too_large' } }, 413));
    const file = new File(['x'], 'd.csv', { type: 'text/csv' });
    await expect(uploadBatch({ file, entityType: 'beneficiary' })).rejects.toMatchObject({
      status: 413,
      code: 'too_large',
    });
  });
});

describe('csrf mutations', () => {
  it('validateBatch / confirmBatch / rollbackBatch / quality / explain POST with csrf', async () => {
    await validateBatch('b1');
    expect(lastUrl()).toBe('/api/admin/import/b1/validate');
    expect(headers()['x-csrf-token']).toBe('imp-csrf');

    await confirmBatch('b1', { mapping: { a: 'b' } });
    expect(lastUrl()).toBe('/api/admin/import/b1/confirm');
    expect(JSON.parse(lastInit().body as string)).toEqual({ mapping: { a: 'b' } });

    await rollbackBatch('b1');
    expect(lastUrl()).toBe('/api/admin/import/b1/rollback');

    await getQualityReport('b1');
    expect(lastUrl()).toBe('/api/admin/import/b1/quality');

    await explainErrors('b1');
    expect(lastUrl()).toBe('/api/admin/import/b1/explain-errors');
  });

  it('template CRUD routes to /templates', async () => {
    await listTemplates('beneficiary');
    expect(lastUrl()).toBe('/api/admin/import/templates?entityType=beneficiary');

    await createTemplate({ name: 'T', entityType: 'beneficiary', level: 'SINGLE', isSharedWithOffice: false });
    expect(lastUrl()).toBe('/api/admin/import/templates');
    expect(lastInit().method).toBe('POST');

    await updateTemplate('t1', { name: 'T2' });
    expect(lastUrl()).toBe('/api/admin/import/templates/t1');
    expect(lastInit().method).toBe('PATCH');

    await deleteTemplate('t1');
    expect(lastUrl()).toBe('/api/admin/import/templates/t1');
    expect(lastInit().method).toBe('DELETE');
  });

  it('returns undefined on a 204 No Content', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(deleteTemplate('t1')).resolves.toBeUndefined();
  });
});

describe('error path', () => {
  it('throws ApiError on non-OK json wrappers', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { code: 'not_found' } }, 404));
    await expect(getBatch('missing')).rejects.toBeInstanceOf(ApiError);
  });
});
