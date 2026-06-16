import { describe, it, expect } from 'vitest';
import { translateFilterGroups } from './filter-groups';
import type { FilterFieldConfig, FilterGroupDto } from './types';

const config: FilterFieldConfig = {
  name: { type: 'text' },
  age: { type: 'number' },
  active: { type: 'boolean' },
  status: { type: 'select' },
  createdAt: { type: 'date' },
  tags: { type: 'array' },
  office: { type: 'text', relation: { path: 'office', field: 'name' } },
};

const group = (conditions: FilterGroupDto['conditions'], operator: 'AND' | 'OR' = 'AND'): FilterGroupDto => ({
  operator,
  conditions,
});

describe('translateFilterGroups', () => {
  it('returns undefined for empty input', () => {
    expect(translateFilterGroups(undefined, config)).toBeUndefined();
    expect(translateFilterGroups([], config)).toBeUndefined();
    expect(translateFilterGroups([group([])], config)).toBeUndefined();
  });

  it('drops unknown fields (allowlist)', () => {
    expect(translateFilterGroups([group([{ field: 'secret', op: 'eq', value: 'x' }])], config)).toBeUndefined();
  });

  it('translates text contains case-insensitively', () => {
    expect(translateFilterGroups([group([{ field: 'name', op: 'contains', value: 'al' }])], config)).toEqual({
      name: { contains: 'al', mode: 'insensitive' },
    });
  });

  it('coerces number and date values', () => {
    expect(translateFilterGroups([group([{ field: 'age', op: 'gte', value: '18' }])], config)).toEqual({
      age: { gte: 18 },
    });
    const out = translateFilterGroups([group([{ field: 'createdAt', op: 'lt', value: '2024-01-01' }])], config) as {
      createdAt: { lt: Date };
    };
    expect(out.createdAt.lt).toBeInstanceOf(Date);
  });

  it('maps boolean and select to equals', () => {
    expect(translateFilterGroups([group([{ field: 'active', op: 'eq', value: 'true' }])], config)).toEqual({
      active: { equals: true },
    });
    expect(translateFilterGroups([group([{ field: 'status', op: 'eq', value: 'open' }])], config)).toEqual({
      status: { equals: 'open' },
    });
  });

  it('maps array contains to has', () => {
    expect(translateFilterGroups([group([{ field: 'tags', op: 'contains', value: 'vip' }])], config)).toEqual({
      tags: { has: 'vip' },
    });
  });

  it('nests relation filters', () => {
    expect(translateFilterGroups([group([{ field: 'office', op: 'contains', value: 'HQ' }])], config)).toEqual({
      office: { name: { contains: 'HQ', mode: 'insensitive' } },
    });
  });

  it('combines conditions within a group by operator and groups by AND', () => {
    const out = translateFilterGroups(
      [
        group(
          [
            { field: 'name', op: 'contains', value: 'a' },
            { field: 'age', op: 'gt', value: '5' },
          ],
          'OR',
        ),
        group([{ field: 'status', op: 'eq', value: 'open' }]),
      ],
      config,
    );
    expect(out).toEqual({
      AND: [
        { OR: [{ name: { contains: 'a', mode: 'insensitive' } }, { age: { gt: 5 } }] },
        { status: { equals: 'open' } },
      ],
    });
  });

  it('skips conditions with empty or invalid values', () => {
    expect(translateFilterGroups([group([{ field: 'age', op: 'gte', value: 'abc' }])], config)).toBeUndefined();
    expect(translateFilterGroups([group([{ field: 'name', op: 'eq', value: '' }])], config)).toBeUndefined();
  });
});
