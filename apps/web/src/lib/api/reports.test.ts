// @vitest-environment jsdom
/**
 * `reports` — wrappers for /api/reports/*. Local `call()` throws ApiError and
 * attaches csrf on mutations. We assert verb+url(+body), the pure URL builder,
 * and the typed error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listTemplates,
  createTemplate,
  submitRenderJob,
  submitExportJob,
  pollJobStatus,
  buildDownloadUrl,
} from './reports';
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
  document.cookie = 'ga10_csrf=rp-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('templates + jobs', () => {
  it('listTemplates GETs /api/reports', async () => {
    await listTemplates();
    expect(lastUrl()).toBe('/api/reports');
  });

  it('createTemplate POSTs with csrf + body', async () => {
    await createTemplate({ name: 'N', queryKey: 'q', parameters: [], template: 'tpl' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/reports', 'POST']);
    expect(headers()['x-csrf-token']).toBe('rp-csrf');
    expect(JSON.parse(lastInit().body as string)).toMatchObject({ name: 'N' });
  });

  it('submitRenderJob / submitExportJob POST per template, encoding the id', async () => {
    await submitRenderJob('id 1', { a: '1' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/reports/id%201/render', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ a: '1' });
    await submitExportJob('id1', { a: '1' }, 'csv');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/reports/id1/export', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ a: '1', format: 'csv' });
  });

  it('pollJobStatus GETs the job, buildDownloadUrl is a pure path', async () => {
    await pollJobStatus('j 1');
    expect(lastUrl()).toBe('/api/reports/jobs/j%201');
    expect(buildDownloadUrl('j 1')).toBe('/api/reports/jobs/j%201/download');
  });
});

describe('error path', () => {
  it('throws ApiError on non-OK', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'forbidden' } }, 403)));
    await expect(listTemplates()).rejects.toBeInstanceOf(ApiError);
    await expect(listTemplates()).rejects.toMatchObject({ status: 403, code: 'forbidden' });
  });
});
