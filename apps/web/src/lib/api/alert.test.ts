// @vitest-environment jsdom
/**
 * `alert` — wrappers for /api/admin/alerts/*. Reads go through `call()`;
 * mutations attach the csrf header. We assert verb+url(+query+body) and the
 * typed error path. (The re-exported recipient helpers live in their own modules.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listAlerts,
  getAlert,
  createAlert,
  editAlert,
  deleteAlert,
  sendAlert,
  markAlertRead,
  bulkDeleteAlerts,
  bulkMarkAlertsRead,
  listAlertTemplates,
  ApiError,
} from './alert';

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
  document.cookie = 'ga10_csrf=al-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('reads', () => {
  it('listAlerts serializes the set filters', async () => {
    await listAlerts({ limit: 20, type: 1, sent: false, search: 'x' });
    const url = lastUrl();
    expect(url).toContain('/api/admin/alerts?');
    expect(url).toContain('limit=20');
    expect(url).toContain('type=1');
    expect(url).toContain('sent=false');
    expect(url).toContain('search=x');
  });

  it('getAlert + listAlertTemplates GET their paths', async () => {
    await getAlert('a1');
    expect(lastUrl()).toBe('/api/admin/alerts/a1');
    await listAlertTemplates();
    expect(lastUrl()).toBe('/api/admin/alert-templates');
  });
});

describe('mutations (csrf)', () => {
  it('createAlert POSTs with csrf + body', async () => {
    await createAlert({ title: 'T', content: 'C', type: 1, priority: 2, recipients: [] });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/alerts', 'POST']);
    expect(headers()['x-csrf-token']).toBe('al-csrf');
    expect(JSON.parse(lastInit().body as string)).toMatchObject({ title: 'T' });
  });

  it('edit PATCHes, delete DELETEs, send/read/bulk POST', async () => {
    await editAlert('a1', { title: 'X' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/alerts/a1', 'PATCH']);
    await deleteAlert('a1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/alerts/a1', 'DELETE']);
    await sendAlert('a1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/alerts/a1/send', 'POST']);
    await markAlertRead('a1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/alerts/a1/read', 'POST']);
    await bulkDeleteAlerts(['a', 'b']);
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/alerts/bulk-delete', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ ids: ['a', 'b'] });
    await bulkMarkAlertsRead(['a']);
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/alerts/bulk-read', 'POST']);
  });
});

describe('error path', () => {
  it('throws ApiError on non-OK', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'forbidden' } }, 403)));
    await expect(getAlert('a1')).rejects.toBeInstanceOf(ApiError);
    await expect(getAlert('a1')).rejects.toMatchObject({ status: 403, code: 'forbidden' });
  });
});
