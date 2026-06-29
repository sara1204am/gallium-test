// @vitest-environment jsdom
/**
 * `organization` — list-fetchers + the `api()` CRUD/link helpers for the
 * /api/admin org catalog (centers/services/activities/...). `api()` always
 * sends the csrf header and throws a PLAIN Error (not ApiError) on non-OK.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listCenters,
  createOrg,
  updateOrg,
  deleteOrg,
  getOrg,
  listLinks,
  attachLink,
  toggleLink,
  detachLink,
  listActivitiesByCenter,
} from './organization';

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
  document.cookie = 'ga10_csrf=org-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('list-fetcher', () => {
  it('listCenters GETs the endpoint', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ rows: [], total: 0 })));
    await listCenters({ search: 'hq' });
    const url = lastUrl();
    expect(url).toContain('/api/admin/centers');
    expect(url).toContain('search=hq');
    expect(lastInit().method).toBe('GET');
  });
});

describe('api() CRUD', () => {
  it('createOrg POSTs with csrf + body', async () => {
    await createOrg('services', { code: 'S', name: 'Svc' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/services', 'POST']);
    expect(headers()['x-csrf-token']).toBe('org-csrf');
    expect(JSON.parse(lastInit().body as string)).toEqual({ code: 'S', name: 'Svc' });
  });

  it('update PUTs, delete DELETEs (no body), get GETs', async () => {
    await updateOrg('centers', 'c1', { name: 'N' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/centers/c1', 'PUT']);
    await deleteOrg('centers', 'c1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/centers/c1', 'DELETE']);
    expect(lastInit().body).toBeUndefined();
    await getOrg('centers', 'c1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/centers/c1', 'GET']);
  });
});

describe('links', () => {
  it('list / attach / toggle / detach route under the parent', async () => {
    await listLinks('centers', 'c1', 'services');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/centers/c1/services', 'GET']);
    await attachLink('centers', 'c1', 'services', 't1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/centers/c1/services', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ targetId: 't1' });
    await toggleLink('centers', 'c1', 'services', 'l1', true);
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/centers/c1/services/l1', 'PATCH']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ enabled: true });
    await detachLink('centers', 'c1', 'services', 'l1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/centers/c1/services/l1', 'DELETE']);
  });

  it('listActivitiesByCenter encodes the lang query', async () => {
    await listActivitiesByCenter('c1', 'es');
    expect(lastUrl()).toBe('/api/admin/centers/c1/activities?lang=es');
  });
});

describe('error path', () => {
  it('throws a plain Error carrying the response error', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: 'boom' }, 500)));
    await expect(getOrg('centers', 'c1')).rejects.toThrow('boom');
  });
});
