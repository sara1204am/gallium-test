import { describe, expect, it } from 'vitest';
import type { FilterGroup } from '../types';
import { computeViewDiff, type ViewSnapshot } from './useViewDiff';

const base: ViewSnapshot = { search: '', sort: null, filterGroups: [], hiddenColumns: [] };

function group(field: string, value: string, operator: 'AND' | 'OR' = 'AND'): FilterGroup {
  return { id: 'g1', operator, conditions: [{ id: 'c1', field, op: 'eq', value }] };
}

describe('computeViewDiff', () => {
  it('returns null when there is no active saved view', () => {
    expect(computeViewDiff({ ...base, search: 'x' }, null)).toBeNull();
  });

  it('returns null when current matches the saved view', () => {
    const saved: ViewSnapshot = { ...base, filterGroups: [group('status', 'active')] };
    const current: ViewSnapshot = { ...base, filterGroups: [group('status', 'active')] };
    expect(computeViewDiff(current, saved)).toBeNull();
  });

  it('ignores condition id and condition order when comparing groups', () => {
    const saved: ViewSnapshot = {
      ...base,
      filterGroups: [{ id: 'a', operator: 'AND', conditions: [
        { id: 'x', field: 'status', op: 'eq', value: 'active' },
        { id: 'y', field: 'office', op: 'eq', value: 'HQ' },
      ] }],
    };
    const current: ViewSnapshot = {
      ...base,
      filterGroups: [{ id: 'b', operator: 'AND', conditions: [
        { id: 'z', field: 'office', op: 'eq', value: 'HQ' },
        { id: 'w', field: 'status', op: 'eq', value: 'active' },
      ] }],
    };
    expect(computeViewDiff(current, saved)).toBeNull();
  });

  it('counts an active search as one change', () => {
    expect(computeViewDiff({ ...base, search: 'nairobi' }, base)).toEqual({
      total: 1, filters: 0, sort: 0, columns: 0, search: 1,
    });
  });

  it('counts a sort change as one', () => {
    const diff = computeViewDiff({ ...base, sort: { field: 'name', dir: 'asc' } }, base);
    expect(diff).toEqual({ total: 1, filters: 0, sort: 1, columns: 0, search: 0 });
  });

  it('counts each hidden-column toggle separately', () => {
    const diff = computeViewDiff({ ...base, hiddenColumns: ['email', 'phone'] }, base);
    expect(diff).toEqual({ total: 2, filters: 0, sort: 0, columns: 2, search: 0 });
  });

  it('counts a changed filter group as one', () => {
    const saved: ViewSnapshot = { ...base, filterGroups: [group('status', 'active')] };
    const current: ViewSnapshot = { ...base, filterGroups: [group('status', 'pending')] };
    expect(computeViewDiff(current, saved)).toEqual({ total: 1, filters: 1, sort: 0, columns: 0, search: 0 });
  });

  it('counts an added filter group as one', () => {
    const current: ViewSnapshot = { ...base, filterGroups: [group('status', 'active')] };
    expect(computeViewDiff(current, base)).toEqual({ total: 1, filters: 1, sort: 0, columns: 0, search: 0 });
  });

  it('sums diffs across fields', () => {
    const saved: ViewSnapshot = { ...base, filterGroups: [group('status', 'active')] };
    const current: ViewSnapshot = {
      search: 'x',
      sort: { field: 'name', dir: 'desc' },
      filterGroups: [group('status', 'pending')],
      hiddenColumns: ['email'],
    };
    expect(computeViewDiff(current, saved)).toEqual({ total: 4, filters: 1, sort: 1, columns: 1, search: 1 });
  });
});
