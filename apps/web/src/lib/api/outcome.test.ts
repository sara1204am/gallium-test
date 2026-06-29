// @vitest-environment jsdom
/**
 * `outcome` — fetch wrappers for the outcome-measurement domain. Every call
 * goes through `api()`, which always sends the csrf header and throws a plain
 * Error (not ApiError) on non-OK. Tests assert verb+url+body + error message.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createScaleOption,
  updateScaleOption,
  deleteScaleOption,
  listIndicators,
  getIndicator,
  createIndicator,
  updateIndicator,
  deleteIndicator,
  listScales,
  getScale,
  listBindings,
  getBinding,
  createBinding,
  updateBinding,
  deleteBinding,
  listBeneficiaryMeasurements,
} from './outcome';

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
  document.cookie = 'ga10_csrf=out-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('scale options', () => {
  it('createScaleOption POSTs with csrf + body', async () => {
    await createScaleOption('s1', { code: 'A', label: 'A', sortOrder: 0 });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/measurement-scales/s1/options', 'POST']);
    expect(headers()['x-csrf-token']).toBe('out-csrf');
    expect(JSON.parse(lastInit().body as string)).toMatchObject({ code: 'A' });
  });

  it('updateScaleOption PUTs, deleteScaleOption DELETEs (no body)', async () => {
    await updateScaleOption('s1', 'o1', { label: 'B' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/measurement-scales/s1/options/o1', 'PUT']);
    await deleteScaleOption('s1', 'o1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/measurement-scales/s1/options/o1', 'DELETE']);
    expect(lastInit().body).toBeUndefined();
  });
});

describe('indicators', () => {
  it('listIndicators builds the paging+search query', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ rows: [], total: 0 }));
    await listIndicators({ search: 'wb', limit: 25 });
    const url = lastUrl();
    expect(url).toContain('/api/admin/indicators?');
    expect(url).toContain('search=wb');
    expect(url).toContain('limit=25');
    expect(lastInit().method).toBe('GET');
  });

  it('indicator CRUD routes to /indicators', async () => {
    await getIndicator('i1');
    expect(lastUrl()).toBe('/api/admin/indicators/i1');
    await createIndicator({ code: 'X', name: 'X', scaleId: 's1' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/indicators', 'POST']);
    await updateIndicator('i1', { name: 'Y' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/indicators/i1', 'PUT']);
    await deleteIndicator('i1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/indicators/i1', 'DELETE']);
  });
});

describe('scales + bindings + measurements', () => {
  it('listScales / getScale GET their paths', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ rows: [] })));
    await listScales();
    expect(lastUrl()).toBe('/api/admin/measurement-scales');
    await getScale('s1');
    expect(lastUrl()).toBe('/api/admin/measurement-scales/s1');
  });

  it('listBindings filters by formDefinitionId', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ rows: [], total: 0 }));
    await listBindings({ formDefinitionId: 'f1' });
    expect(lastUrl()).toContain('/api/admin/indicator-bindings?formDefinitionId=f1');
  });

  it('binding CRUD routes to /indicator-bindings', async () => {
    await getBinding('b1');
    expect(lastUrl()).toBe('/api/admin/indicator-bindings/b1');
    await createBinding({ formDefinitionId: 'f1', fieldName: 'q', indicatorId: 'i1', scaleId: 's1' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/indicator-bindings', 'POST']);
    await updateBinding('b1', { fieldName: 'q2' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/indicator-bindings/b1', 'PUT']);
    await deleteBinding('b1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/indicator-bindings/b1', 'DELETE']);
  });

  it('listBeneficiaryMeasurements builds the per-beneficiary path + indicator filter', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ rows: [] }));
    await listBeneficiaryMeasurements('ben1', { indicatorId: 'i1' });
    expect(lastUrl()).toBe('/api/beneficiaries/ben1/measurements?indicatorId=i1');
  });
});

describe('error path', () => {
  it('throws a plain Error carrying the response error', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'boom' }, 500));
    await expect(getIndicator('i1')).rejects.toThrow('boom');
  });
});
