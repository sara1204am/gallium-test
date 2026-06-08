import { describe, expect, it } from 'vitest';
import type { FilterGroup, Row } from '../types';
import { applyFilterGroups, ordinalCompare } from './useDerivedRows';

const rows: Row[] = [
  { id: '1', name: 'Ana', age: 18, status: 'active' },
  { id: '2', name: 'Beto', age: 25, status: 'pending' },
  { id: '3', name: 'Cira', age: 30, status: 'active' },
];

const group = (
  operator: 'AND' | 'OR',
  conds: Array<[op: FilterGroup['conditions'][0]['op'], field: string, value: string]>,
): FilterGroup => ({
  id: 'g',
  operator,
  conditions: conds.map(([op, field, value], i) => ({ id: `c${i}`, field, op, value })),
});

describe('applyFilterGroups', () => {
  it('returns all rows when there are no groups', () => {
    expect(applyFilterGroups(rows, [])).toHaveLength(3);
  });

  it('eq/neq compare case-insensitively as strings', () => {
    expect(applyFilterGroups(rows, [group('AND', [['eq', 'status', 'active']])]).map((r) => r.id)).toEqual(['1', '3']);
    expect(applyFilterGroups(rows, [group('AND', [['neq', 'status', 'active']])]).map((r) => r.id)).toEqual(['2']);
  });

  it('contains / not_contains use substring match', () => {
    expect(applyFilterGroups(rows, [group('AND', [['contains', 'name', 'a']])]).map((r) => r.id)).toEqual(['1', '3']);
    expect(applyFilterGroups(rows, [group('AND', [['not_contains', 'name', 'a']])]).map((r) => r.id)).toEqual(['2']);
  });

  it('gte/lte operate numerically', () => {
    expect(applyFilterGroups(rows, [group('AND', [['gte', 'age', '25']])]).map((r) => r.id)).toEqual(['2', '3']);
    expect(applyFilterGroups(rows, [group('AND', [['lte', 'age', '18']])]).map((r) => r.id)).toEqual(['1']);
  });

  it('combines conditions within a group by its operator', () => {
    // AND: status=active AND age>=30 → only Cira
    expect(
      applyFilterGroups(rows, [group('AND', [['eq', 'status', 'active'], ['gte', 'age', '30']])]).map((r) => r.id),
    ).toEqual(['3']);
    // OR: status=pending OR age<=18 → Ana + Beto
    expect(
      applyFilterGroups(rows, [group('OR', [['eq', 'status', 'pending'], ['lte', 'age', '18']])]).map((r) => r.id),
    ).toEqual(['1', '2']);
  });

  it('ANDs multiple groups together', () => {
    const groups = [group('AND', [['eq', 'status', 'active']]), group('AND', [['gte', 'age', '30']])];
    expect(applyFilterGroups(rows, groups).map((r) => r.id)).toEqual(['3']);
  });
});

describe('ordinalCompare', () => {
  it('is numeric when both sides parse as finite numbers', () => {
    expect(ordinalCompare(30, '25')).toBeGreaterThan(0);
    expect(ordinalCompare(18, '25')).toBeLessThan(0);
  });

  it('falls back to locale string compare for non-numeric values', () => {
    expect(ordinalCompare('2024-01-02', '2024-01-01')).toBeGreaterThan(0);
  });
});
