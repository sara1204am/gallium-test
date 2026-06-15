import { describe, it, expect, vi } from 'vitest';
import { encodeCursor, decodeCursor, combineWhere, listKeyset } from './keyset';
import type { SortFieldConfig } from './types';

describe('cursor codec', () => {
  it('round-trips a value + id', () => {
    const c = encodeCursor('2024-01-01T00:00:00.000Z', 'id-1');
    expect(decodeCursor(c)).toEqual({ sortValue: '2024-01-01T00:00:00.000Z', id: 'id-1' });
  });
  it('returns null for garbage', () => {
    expect(decodeCursor('not-base64-json')).toBeNull();
  });
});

describe('combineWhere', () => {
  it('returns base when no extra', () => {
    expect(combineWhere({ a: 1 })).toEqual({ a: 1 });
    expect(combineWhere({ a: 1 }, {})).toEqual({ a: 1 });
  });
  it('ANDs base with extra', () => {
    expect(combineWhere({ a: 1 }, { b: 2 })).toEqual({ AND: [{ a: 1 }, { b: 2 }] });
  });
});

const sortConfig: SortFieldConfig = {
  createdAt: { isDate: true },
  name: {},
  office: { relation: { path: 'office', field: 'name' } },
};

type RowT = { id: string; name?: string; createdAt?: Date; office?: { name: string } };

describe('listKeyset', () => {
  it('returns nextCursor when there are more rows and pops the extra', async () => {
    const rows: RowT[] = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
      { id: 'c', name: 'C' },
    ];
    const findMany = vi.fn().mockResolvedValue(rows);
    const count = vi.fn().mockResolvedValue(10);
    const res = await listKeyset<RowT>({
      findMany,
      count,
      baseWhere: { softDelete: false },
      sort: { field: 'name', dir: 'asc' },
      sortConfig,
      defaultSortField: 'createdAt',
      limit: 2,
    });
    expect(res.rows.map((r) => r.id)).toEqual(['a', 'b']);
    expect(res.total).toBe(10);
    expect(decodeCursor(res.nextCursor!)).toEqual({ sortValue: 'B', id: 'b' });
    // orderBy: sort field then id tie-break
    expect(findMany.mock.calls[0]![0].orderBy).toEqual([{ name: 'asc' }, { id: 'asc' }]);
    expect(findMany.mock.calls[0]![0].take).toBe(3);
  });

  it('no nextCursor when rows fit within the limit', async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: 'a' }]);
    const count = vi.fn().mockResolvedValue(1);
    const res = await listKeyset<RowT>({
      findMany,
      count,
      baseWhere: {},
      sortConfig,
      defaultSortField: 'createdAt',
      limit: 25,
    });
    expect(res.nextCursor).toBeUndefined();
  });

  it('falls back to the default sort field for unknown sort', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const count = vi.fn().mockResolvedValue(0);
    await listKeyset<RowT>({
      findMany,
      count,
      baseWhere: {},
      sort: { field: 'evil', dir: 'asc' },
      sortConfig,
      defaultSortField: 'createdAt',
      limit: 10,
    });
    expect(findMany.mock.calls[0]![0].orderBy).toEqual([{ createdAt: 'asc' }, { id: 'asc' }]);
  });

  it('applies a keyset predicate when a cursor is provided (relation sort)', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const count = vi.fn().mockResolvedValue(0);
    await listKeyset<RowT>({
      findMany,
      count,
      baseWhere: { softDelete: false },
      sort: { field: 'office', dir: 'asc' },
      sortConfig,
      defaultSortField: 'createdAt',
      cursor: encodeCursor('HQ', 'id-1'),
      limit: 10,
    });
    const where = findMany.mock.calls[0]![0].where;
    expect(where).toEqual({
      AND: [
        { softDelete: false },
        {
          OR: [
            { office: { name: { gt: 'HQ' } } },
            { office: { name: 'HQ' }, id: { gt: 'id-1' } },
          ],
        },
      ],
    });
  });
});
