// @vitest-environment jsdom
/**
 * useTreeState unit tests — pure UI logic (expand/collapse + client-side search).
 *
 * Covers:
 *  1. initExpandedKeys: auto-expand depth<2 nodes that have children.
 *  2. toggleExpand: removes/re-adds a key.
 *  3. expandAll / collapseAll.
 *  4. search by name → filteredIds + auto-expanded ancestors.
 *  5. search by typeLabel.
 *  6. clearing filter restores pre-search expandedKeys.
 *  7. visibleRoots with and without filter.
 */

import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';

import type { OfficeRow, OfficeType } from '@/lib/api/office';
import { useTreeState } from './useTreeState';

// ─── Fixture factory ──────────────────────────────────────────────────────────

function makeOffice(
  overrides: Partial<OfficeRow> & Pick<OfficeRow, 'id' | 'code' | 'typeId'>,
): OfficeRow {
  return {
    name: null,
    icon: null,
    countryCt: null,
    address: null,
    addressStreet: null,
    addressPostalCode: null,
    addressCity: null,
    addressCountry: null,
    regionCt: null,
    cityCt: null,
    gpsCoordinates: null,
    hours: null,
    phone: null,
    notes: null,
    officeDependencyId: null,
    softDelete: false,
    status: true,
    aiMonthlyLimitUsd: 0,
    createdAt: null,
    ...overrides,
  };
}

// ─── Fixture ──────────────────────────────────────────────────────────────────

const r1 = makeOffice({ id: 'r1', code: 'HQ-001', name: 'Headquarters', typeId: 'HQ' as OfficeType });
const c1 = makeOffice({
  id: 'c1',
  code: 'NYC-001',
  name: 'NYC General Hospital',
  typeId: 'HOSPITAL' as OfficeType,
  cityCt: 'New York',
  officeDependencyId: 'r1',
});
const g1 = makeOffice({
  id: 'g1',
  code: 'NYC-LAB-01',
  name: 'NYC Lab',
  typeId: 'LABORATORY' as OfficeType,
  officeDependencyId: 'c1',
});
const r2 = makeOffice({
  id: 'r2',
  code: 'WEST-001',
  name: 'West Region',
  typeId: 'REGIONAL_OFFICE' as OfficeType,
});
const d1 = makeOffice({
  id: 'd1',
  code: 'DEL-001',
  name: 'Deleted Office',
  typeId: 'OTHER' as OfficeType,
  officeDependencyId: 'r1',
  softDelete: true,
});

const offices: OfficeRow[] = [r1, c1, g1, r2, d1];

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('useTreeState', () => {
  // 1. initExpandedKeys
  describe('initial expandedKeys (initExpandedKeys)', () => {
    it('expands r1 (root with children, depth 0)', () => {
      const { result } = renderHook(() => useTreeState(offices));
      expect(result.current.expandedKeys['r1']).toBe(true);
    });

    it('expands c1 (child with children, depth 1)', () => {
      const { result } = renderHook(() => useTreeState(offices));
      expect(result.current.expandedKeys['c1']).toBe(true);
    });

    it('does NOT expand g1 (leaf at depth 2 — no children)', () => {
      const { result } = renderHook(() => useTreeState(offices));
      expect(result.current.expandedKeys['g1']).toBeFalsy();
    });

    it('does NOT expand r2 (root with no children)', () => {
      const { result } = renderHook(() => useTreeState(offices));
      expect(result.current.expandedKeys['r2']).toBeFalsy();
    });

    it('does NOT expand d1 (soft-deleted)', () => {
      const { result } = renderHook(() => useTreeState(offices));
      expect(result.current.expandedKeys['d1']).toBeFalsy();
    });
  });

  // 2. toggleExpand
  describe('toggleExpand', () => {
    it('removes r1 from expandedKeys when called once', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.toggleExpand('r1'); });
      expect(result.current.expandedKeys['r1']).toBeFalsy();
    });

    it('re-adds r1 when called twice', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.toggleExpand('r1'); });
      act(() => { result.current.toggleExpand('r1'); });
      expect(result.current.expandedKeys['r1']).toBe(true);
    });
  });

  // forceExpand
  describe('forceExpand', () => {
    it('expands a collapsed node', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.collapseAll(); });
      act(() => { result.current.forceExpand('r1'); });
      expect(result.current.expandedKeys['r1']).toBe(true);
    });

    it('keeps an already-expanded node expanded (does NOT collapse)', () => {
      const { result } = renderHook(() => useTreeState(offices));
      // r1 is expanded by default (has children at depth 0)
      expect(result.current.expandedKeys['r1']).toBe(true);
      act(() => { result.current.forceExpand('r1'); });
      expect(result.current.expandedKeys['r1']).toBe(true);
    });
  });

  // 3. expandAll / collapseAll
  describe('expandAll / collapseAll', () => {
    it('expandAll: r1 and c1 are both expanded', () => {
      const { result } = renderHook(() => useTreeState(offices));
      // Collapse first so we can confirm the change
      act(() => { result.current.collapseAll(); });
      act(() => { result.current.expandAll(); });
      expect(result.current.expandedKeys['r1']).toBe(true);
      expect(result.current.expandedKeys['c1']).toBe(true);
    });

    it('expandAll: soft-deleted d1 is NOT in expandedKeys', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.expandAll(); });
      expect(result.current.expandedKeys['d1']).toBeFalsy();
    });

    it('collapseAll: expandedKeys is empty', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.collapseAll(); });
      expect(Object.keys(result.current.expandedKeys).length).toBe(0);
    });
  });

  // 4. search by name → filteredIds + ancestors
  describe('setFilter (name match)', () => {
    it('filteredIds contains c1 when searching "hospital"', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.setFilter('hospital'); });
      expect(result.current.filteredIds?.has('c1')).toBe(true);
    });

    it('filteredIds contains ancestor r1 when searching "hospital"', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.setFilter('hospital'); });
      expect(result.current.filteredIds?.has('r1')).toBe(true);
    });

    it('filteredIds does NOT contain r2 when searching "hospital"', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.setFilter('hospital'); });
      expect(result.current.filteredIds?.has('r2')).toBeFalsy();
    });

    it('filteredIds does NOT contain g1 when searching "hospital"', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.setFilter('hospital'); });
      expect(result.current.filteredIds?.has('g1')).toBeFalsy();
    });

    it('filteredIds does NOT contain d1 (soft-deleted) when searching "hospital"', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.setFilter('hospital'); });
      expect(result.current.filteredIds?.has('d1')).toBeFalsy();
    });

    it('expandedKeys includes ancestors r1 and c1 after searching "hospital" (auto-expand)', () => {
      const { result } = renderHook(() => useTreeState(offices));
      // Collapse everything first to make the assertion unambiguous
      act(() => { result.current.collapseAll(); });
      act(() => { result.current.setFilter('hospital'); });
      expect(result.current.expandedKeys['r1']).toBe(true);
    });

    it('expandedKeys includes c1 in filteredIds after searching "hospital"', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.collapseAll(); });
      act(() => { result.current.setFilter('hospital'); });
      expect(result.current.expandedKeys['c1']).toBe(true);
    });
  });

  // 5. search by typeLabel
  describe('setFilter (typeLabel match)', () => {
    it('filteredIds contains g1 when searching "laboratory"', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.setFilter('laboratory'); });
      expect(result.current.filteredIds?.has('g1')).toBe(true);
    });

    it('filteredIds contains ancestor c1 when searching "laboratory"', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.setFilter('laboratory'); });
      expect(result.current.filteredIds?.has('c1')).toBe(true);
    });

    it('filteredIds contains ancestor r1 when searching "laboratory"', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.setFilter('laboratory'); });
      expect(result.current.filteredIds?.has('r1')).toBe(true);
    });
  });

  // 6. clearing filter restores pre-search expandedKeys
  describe('clearing filter', () => {
    it('filteredIds is null after setFilter("")', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.setFilter('hospital'); });
      act(() => { result.current.setFilter(''); });
      expect(result.current.filteredIds).toBeNull();
    });

    it('expandedKeys is restored to pre-search state after clearing', () => {
      const { result } = renderHook(() => useTreeState(offices));
      // Collapse everything first, capture state pre-search
      act(() => { result.current.collapseAll(); });
      // Searching auto-expands some keys
      act(() => { result.current.setFilter('hospital'); });
      expect(result.current.expandedKeys['r1']).toBe(true);
      // Clear search → restore collapsed state
      act(() => { result.current.setFilter(''); });
      expect(result.current.expandedKeys['r1']).toBeFalsy();
      expect(Object.keys(result.current.expandedKeys).length).toBe(0);
    });

    it('does not re-restore when filter is cleared twice', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.collapseAll(); });
      act(() => { result.current.setFilter('hospital'); });
      act(() => { result.current.setFilter(''); });
      // Toggle r1 after restore
      act(() => { result.current.toggleExpand('r1'); });
      expect(result.current.expandedKeys['r1']).toBe(true);
      // Clear again (filter is already empty, no-op)
      act(() => { result.current.setFilter(''); });
      // r1 should still be expanded (no stale restore)
      expect(result.current.expandedKeys['r1']).toBe(true);
    });
  });

  // 7. visibleRoots
  describe('visibleRoots', () => {
    it('returns non-deleted roots [r1, r2] when no filter', () => {
      const { result } = renderHook(() => useTreeState(offices));
      const ids = result.current.visibleRoots.map(o => o.id);
      expect(ids).toContain('r1');
      expect(ids).toContain('r2');
      expect(ids).not.toContain('d1');
      expect(ids).not.toContain('c1');
      expect(ids).not.toContain('g1');
    });

    it('returns only [r1] when filter is "hospital"', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.setFilter('hospital'); });
      const ids = result.current.visibleRoots.map(o => o.id);
      expect(ids).toEqual(['r1']);
    });

    it('excludes r2 from visibleRoots when filter is "hospital"', () => {
      const { result } = renderHook(() => useTreeState(offices));
      act(() => { result.current.setFilter('hospital'); });
      expect(result.current.visibleRoots.map(o => o.id)).not.toContain('r2');
    });
  });
});
