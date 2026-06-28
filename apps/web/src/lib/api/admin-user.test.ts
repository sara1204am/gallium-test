// @vitest-environment jsdom
/**
 * `admin-user` — fetch wrappers for /api/admin/users/* (+ roles, invites).
 * Local `call()` throws ApiError and attaches csrf on mutations. Covers
 * verb+url(+body), the list-fetcher endpoint, and the typed error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listAdminUsers,
  getAdminUser,
  updateAdminUser,
  deactivateAdminUser,
  sendInvitation,
  addUserRole,
  removeUserRole,
  addUserOffice,
  removeUserOffice,
  listRoles,
  acceptInvitation,
} from './admin-user';
import { ApiError } from './client';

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
  document.cookie = 'ga10_csrf=au-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('reads', () => {
  it('listAdminUsers GETs the toolkit endpoint', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ rows: [], total: 0 })));
    await listAdminUsers({ search: 'jo', limit: 10 });
    const url = lastUrl();
    expect(url).toContain('/api/admin/users?');
    expect(url).toContain('search=jo');
    expect(url).toContain('limit=10');
    expect(lastInit().method).toBe('GET');
  });

  it('getAdminUser / listRoles GET their paths', async () => {
    await getAdminUser('u1');
    expect(lastUrl()).toBe('/api/admin/users/u1');
    await listRoles();
    expect(lastUrl()).toBe('/api/admin/roles');
  });
});

describe('csrf mutations', () => {
  it('updateAdminUser PUTs with csrf + body', async () => {
    await updateAdminUser('u1', { firstName: 'A' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/users/u1', 'PUT']);
    expect(headers()['x-csrf-token']).toBe('au-csrf');
    expect(JSON.parse(lastInit().body as string)).toEqual({ firstName: 'A' });
  });

  it('deactivate DELETEs, invite POSTs', async () => {
    await deactivateAdminUser('u1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/users/u1', 'DELETE']);
    await sendInvitation({ email: 'x@y.z', roleId: 'r1' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/users/invite', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toMatchObject({ email: 'x@y.z' });
  });

  it('role + office attach/detach route correctly', async () => {
    await addUserRole('u1', 'r1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/users/u1/roles', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ roleId: 'r1' });
    await removeUserRole('u1', 'r1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/users/u1/roles/r1', 'DELETE']);
    await addUserOffice('u1', 'o1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/users/u1/offices', 'POST']);
    await removeUserOffice('u1', 'o1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/users/u1/offices/o1', 'DELETE']);
  });

  it('acceptInvitation POSTs without csrf', async () => {
    await acceptInvitation({ token: 't', firstName: 'A', lastName: 'B', password: 'p' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/auth/accept-invite', 'POST']);
  });
});

describe('error path', () => {
  it('throws ApiError on non-OK', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'forbidden' } }, 403)));
    await expect(getAdminUser('u1')).rejects.toBeInstanceOf(ApiError);
    await expect(getAdminUser('u1')).rejects.toMatchObject({ status: 403, code: 'forbidden' });
  });
});
