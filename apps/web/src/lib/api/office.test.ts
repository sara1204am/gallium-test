// @vitest-environment jsdom
/**
 * `office` — fetch wrappers for /api/admin/offices/*. Covers tree/list/get,
 * the CSRF mutations, querystrings, the relations builder, AI helpers, and the
 * typed error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getOfficeTree,
  listOffices,
  getOffice,
  createOffice,
  updateOffice,
  moveOffice,
  deleteOffice,
  getTrash,
  restoreOffice,
  getOfficeStats,
  getOfficeRelations,
  fillOfficeGps,
  standardizeOfficeAddress,
} from './office';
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
  document.cookie = 'ga10_csrf=off-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('reads', () => {
  it('getOfficeTree requests tree=1', async () => {
    await getOfficeTree();
    expect(lastUrl()).toBe('/api/admin/offices?tree=1');
  });

  it('listOffices drops empty opts, serializes set ones', async () => {
    await listOffices();
    expect(lastUrl()).toBe('/api/admin/offices');
    await listOffices({ limit: 50, search: 'clinic' });
    const url = lastUrl();
    expect(url).toContain('/api/admin/offices?');
    expect(url).toContain('limit=50');
    expect(url).toContain('search=clinic');
  });

  it('getOffice / getTrash / getOfficeStats GET their paths', async () => {
    await getOffice('o 1');
    expect(lastUrl()).toBe('/api/admin/offices/o%201');
    await getTrash();
    expect(lastUrl()).toBe('/api/admin/offices/trash');
    await getOfficeStats('o1');
    expect(lastUrl()).toBe('/api/admin/offices/o1/stats');
  });

  it('getOfficeRelations builds the entity + paging query', async () => {
    await getOfficeRelations('o1', 'users', { cursor: 'c1', limit: 10 });
    const url = lastUrl();
    expect(url).toContain('/api/admin/offices/o1/relations?');
    expect(url).toContain('entity=users');
    expect(url).toContain('cursor=c1');
    expect(url).toContain('limit=10');
  });
});

describe('csrf mutations', () => {
  it('createOffice POSTs with csrf + body', async () => {
    await createOffice({ code: 'HQ' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/offices', 'POST']);
    expect(headers()['x-csrf-token']).toBe('off-csrf');
    expect(JSON.parse(lastInit().body as string)).toEqual({ code: 'HQ' });
  });

  it('updateOffice PUTs, moveOffice PUTs /move, deleteOffice DELETEs, restoreOffice POSTs', async () => {
    await updateOffice('o1', { name: 'N' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/offices/o1', 'PUT']);
    await moveOffice('o1', 'p1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/offices/o1/move', 'PUT']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ parentId: 'p1' });
    await deleteOffice('o1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/offices/o1', 'DELETE']);
    await restoreOffice('o1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/offices/o1/restore', 'POST']);
  });

  it('AI helpers POST their endpoints', async () => {
    await fillOfficeGps({ address: 'X' });
    expect(lastUrl()).toBe('/api/ai/office-gps');
    await standardizeOfficeAddress({ address: 'X' });
    expect(lastUrl()).toBe('/api/ai/office-standardize-address');
  });
});

describe('error path', () => {
  it('throws ApiError on non-OK', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'forbidden' } }, 403)));
    await expect(getOffice('o1')).rejects.toBeInstanceOf(ApiError);
    await expect(getOffice('o1')).rejects.toMatchObject({ status: 403, code: 'forbidden' });
  });
});
