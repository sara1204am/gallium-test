// @vitest-environment jsdom
/**
 * `dashboard` — wrappers for /api/dashboards/*. Every route returns a WRAPPED
 * envelope that the wrapper unwraps; mutations attach the csrf header. We assert
 * verb+url(+body), the unwrap, and the typed error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listDashboards,
  getDashboard,
  createDashboard,
  patchDashboard,
  deleteDashboard,
  duplicateDashboard,
  reorderDashboards,
  fetchWidgetData,
  generateAiWidget,
  ApiError,
} from './dashboard';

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
  document.cookie = 'ga10_csrf=db-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('reads (unwrap)', () => {
  it('listDashboards unwraps .dashboards', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ dashboards: [{ id: 'd1' }] })));
    const r = await listDashboards();
    expect(lastUrl()).toBe('/api/dashboards');
    expect(r).toEqual([{ id: 'd1' }]);
  });

  it('getDashboard unwraps .dashboard', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ dashboard: { id: 'd1' } })));
    const r = await getDashboard('d1');
    expect(lastUrl()).toBe('/api/dashboards/d1');
    expect(r).toEqual({ id: 'd1' });
  });
});

describe('mutations (csrf)', () => {
  it('createDashboard POSTs with csrf + body', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ dashboard: { id: 'd1' } })));
    await createDashboard({ name: 'N', template: 'blank' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/dashboards', 'POST']);
    expect(headers()['x-csrf-token']).toBe('db-csrf');
    expect(JSON.parse(lastInit().body as string)).toMatchObject({ name: 'N' });
  });

  it('patch PATCHes, delete DELETEs, duplicate + reorder POST', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ dashboard: { id: 'd1' }, ok: true })));
    await patchDashboard('d1', { name: 'X' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/dashboards/d1', 'PATCH']);
    await deleteDashboard('d1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/dashboards/d1', 'DELETE']);
    await duplicateDashboard('d1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/dashboards/d1/duplicate', 'POST']);
    await reorderDashboards(['a', 'b']);
    expect([lastUrl(), lastInit().method]).toEqual(['/api/dashboards/reorder', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ orderedIds: ['a', 'b'] });
  });

  it('fetchWidgetData unwraps .data, generateAiWidget unwraps .spec', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ data: { kind: 'kpi' } })));
    const d = await fetchWidgetData({ source: 'kpi' } as unknown as Parameters<typeof fetchWidgetData>[0]);
    expect(lastUrl()).toBe('/api/dashboards/widget-data');
    expect(d).toEqual({ kind: 'kpi' });
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ spec: { title: 'T' } })));
    const s = await generateAiWidget({ prompt: 'p' } as Parameters<typeof generateAiWidget>[0]);
    expect(lastUrl()).toBe('/api/dashboards/ai-widget');
    expect(s).toEqual({ title: 'T' });
  });
});

describe('error path', () => {
  it('throws ApiError on non-OK', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'forbidden' } }, 403)));
    await expect(getDashboard('d1')).rejects.toBeInstanceOf(ApiError);
    await expect(getDashboard('d1')).rejects.toMatchObject({ status: 403, code: 'forbidden' });
  });
});
