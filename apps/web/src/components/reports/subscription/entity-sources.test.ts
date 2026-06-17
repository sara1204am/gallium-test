import { describe, expect, it, vi, afterEach } from 'vitest';
import { getEntitySource, formatEntityLabel, searchEntity } from './entity-sources';

afterEach(() => { vi.restoreAllMocks(); });

describe('getEntitySource', () => {
  it('returns the beneficiary source', () => {
    expect(getEntitySource('beneficiary')?.url).toBe('/api/beneficiaries');
    expect(getEntitySource('beneficiary')?.emailField).toBe('email');
  });
  it('returns null for unknown/missing keys', () => {
    expect(getEntitySource('nope')).toBeNull();
    expect(getEntitySource(undefined)).toBeNull();
  });
});

describe('formatEntityLabel', () => {
  it('interpolates {field} tokens incl. nested paths', () => {
    const row = { firstName: 'María', lastName: 'Gómez', office: { name: 'La Paz' } };
    expect(formatEntityLabel('{firstName} {lastName} — {office.name}', row)).toBe('María Gómez — La Paz');
  });
  it('drops missing tokens and collapses spaces', () => {
    expect(formatEntityLabel('{firstName} {missing}', { firstName: 'Ana' })).toBe('Ana');
  });
});

describe('searchEntity', () => {
  it('hits the source url with the search param and returns rows', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ rows: [{ id: '1', firstName: 'Ana' }] }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const source = getEntitySource('beneficiary')!;
    const rows = await searchEntity(source, 'an');
    expect(fetchMock).toHaveBeenCalledWith('/api/beneficiaries?search=an', expect.anything());
    expect(rows).toEqual([{ id: '1', firstName: 'Ana' }]);
  });
  it('returns [] on a non-ok response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    const rows = await searchEntity(getEntitySource('beneficiary')!, 'x');
    expect(rows).toEqual([]);
  });
});
