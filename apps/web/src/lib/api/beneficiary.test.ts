// @vitest-environment jsdom
/**
 * `beneficiary` — CRUD wrappers for /api/beneficiaries/*. Reads/writes can
 * route offline via `selectBackend`, so we force online and stub the data
 * layer. Covers list-fetcher, the CSRF mutations, search unwrap, and errors.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/data/selector', () => ({ selectBackend: () => 'online' }));
vi.mock('@/lib/data/repo-helpers', () => ({ repoGetMany: vi.fn(), repoGetOne: vi.fn() }));
vi.mock('@/lib/data', () => ({ dataRepository: { upsert: vi.fn(), remove: vi.fn() } }));

import {
  listBeneficiaries,
  getBeneficiary,
  createBeneficiary,
  updateBeneficiary,
  deleteBeneficiary,
  restoreBeneficiary,
  searchBeneficiaries,
} from './beneficiary';
import { ApiError } from './auth';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;
const lastUrl = () => String(fetchMock.mock.calls.at(-1)?.[0]);
const lastInit = () => fetchMock.mock.calls.at(-1)?.[1] as RequestInit;
const headers = () => lastInit().headers as Record<string, string>;

const baseCreate = {
  firstName: 'A',
  lastName: 'B',
  email: 'a@b.c',
  username: 'ab',
  password: 'pw',
};

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ ok: true })));
  vi.stubGlobal('fetch', fetchMock);
  document.cookie = 'ga10_csrf=ben-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('reads', () => {
  it('listBeneficiaries GETs /beneficiaries and normalizes the envelope', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ rows: [{ id: 'b1' }], total: 1, nextCursor: 'n1' }));
    const out = await listBeneficiaries({ status: 'active' });
    expect(out).toEqual({ rows: [{ id: 'b1' }], total: 1, nextCursor: 'n1' });
    expect(lastUrl()).toContain('/api/beneficiaries?status=active');
  });

  it('getBeneficiary GETs the id path, includeDeleted query when set', async () => {
    await getBeneficiary('b 1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b%201', 'GET']);
    await getBeneficiary('b1', { includeDeleted: true });
    expect(lastUrl()).toBe('/api/beneficiaries/b1?includeDeleted=1');
  });

  it('searchBeneficiaries unwraps .rows', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ rows: [{ id: 'b1' }] }));
    const out = await searchBeneficiaries('jo', 5);
    expect(out).toEqual([{ id: 'b1' }]);
    const url = lastUrl();
    expect(url).toContain('/api/beneficiaries/search?');
    expect(url).toContain('q=jo');
    expect(url).toContain('limit=5');
  });
});

describe('csrf mutations', () => {
  it('createBeneficiary POSTs with csrf + body', async () => {
    await createBeneficiary(baseCreate);
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries', 'POST']);
    expect(headers()['x-csrf-token']).toBe('ben-csrf');
    expect(JSON.parse(lastInit().body as string)).toMatchObject({ username: 'ab' });
  });

  it('updateBeneficiary PUTs, deleteBeneficiary DELETEs, restoreBeneficiary POSTs', async () => {
    await updateBeneficiary('b1', { firstName: 'Z' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b1', 'PUT']);
    await deleteBeneficiary('b1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b1', 'DELETE']);
    await restoreBeneficiary('b1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b1/restore', 'POST']);
  });
});

describe('error path', () => {
  it('throws ApiError with details on non-OK', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse({ error: { code: 'validation', details: { email: 'bad' } } }, 422)),
    );
    await expect(getBeneficiary('b1')).rejects.toBeInstanceOf(ApiError);
    await expect(getBeneficiary('b1')).rejects.toMatchObject({
      status: 422,
      code: 'validation',
      details: { email: 'bad' },
    });
  });
});
