'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { OFFICE_TYPE_LABELS } from '@/components/offices/office-types';
import type { OfficeRow } from '@/lib/api/office';

// ─── Pure helpers (exported for testing in isolation if needed) ───────────────

/**
 * Returns the Set of all ancestor ids for a given office id.
 * Walks up the flat list via officeDependencyId.
 */
export function getAncestorIds(officeId: string, offices: OfficeRow[]): Set<string> {
  const ids = new Set<string>();
  let cur = offices.find(o => o.id === officeId);
  while (cur && cur.officeDependencyId) {
    ids.add(cur.officeDependencyId);
    cur = offices.find(o => o.id === cur!.officeDependencyId);
  }
  return ids;
}

/**
 * Auto-expand all nodes that have children and are within `depth` levels from a
 * root (0-indexed). Soft-deleted nodes are never expanded.
 */
export function initExpandedKeys(
  offices: OfficeRow[],
  depth = 2,
): Record<string, boolean> {
  const keys: Record<string, boolean> = {};

  function walk(id: string, d: number) {
    if (d >= depth) return;
    const children = offices.filter(
      o => o.officeDependencyId === id && !o.softDelete,
    );
    if (children.length) {
      keys[id] = true;
      children.forEach(c => {
        walk(c.id, d + 1);
      });
    }
  }

  offices
    .filter(o => !o.softDelete && !o.officeDependencyId)
    .forEach(o => {
      walk(o.id, 0);
    });

  return keys;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export interface UseTreeStateReturn {
  /** Map of expanded node ids → true */
  expandedKeys: Record<string, boolean>;
  /** Toggle expand/collapse for a single node */
  toggleExpand: (id: string) => void;
  /** Idempotently expand a single node (never collapses) */
  forceExpand: (id: string) => void;
  /** Expand every non-deleted node */
  expandAll: () => void;
  /** Collapse every node */
  collapseAll: () => void;
  /** Current search string */
  filter: string;
  /** Update the search string */
  setFilter: (v: string) => void;
  /**
   * Set of ids visible under the current search (matches + their ancestors).
   * `null` when no filter is active.
   */
  filteredIds: Set<string> | null;
  /**
   * Non-deleted root offices. Filtered to those present in `filteredIds` when a
   * search is active.
   */
  visibleRoots: OfficeRow[];
}

export function useTreeState(offices: OfficeRow[]): UseTreeStateReturn {
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>(
    () => initExpandedKeys(offices),
  );
  const [filter, setFilterState] = useState('');

  /**
   * Snapshot of expandedKeys captured the moment a filter is applied.
   * Restored when the filter is cleared.
   * `null` means no active filter has been started (or filter was already
   * cleared and snapshot consumed).
   */
  const preSearchKeysRef = useRef<Record<string, boolean> | null>(null);

  // ── Derived: filteredIds ────────────────────────────────────────────────────

  const filteredIds = useMemo<Set<string> | null>(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return null;

    const matched = offices.filter(
      o =>
        !o.softDelete &&
        ((o.name ?? '').toLowerCase().includes(q) ||
          (o.code ?? '').toLowerCase().includes(q) ||
          (o.cityCt ?? '').toLowerCase().includes(q) ||
          (o.typeId ? (OFFICE_TYPE_LABELS[o.typeId] ?? '').toLowerCase().includes(q) : false)),
    );

    const ids = new Set(matched.map(o => o.id));
    matched.forEach(o => {
      getAncestorIds(o.id, offices).forEach(id => {
        ids.add(id);
      });
    });
    return ids;
  }, [filter, offices]);

  // ── Effect: auto-expand ancestors when search becomes active ───────────────

  useEffect(() => {
    if (filteredIds === null) return;
    const expandForFilter: Record<string, boolean> = {};
    filteredIds.forEach(id => {
      expandForFilter[id] = true;
    });
    setExpandedKeys(prev => ({ ...prev, ...expandForFilter }));
  }, [filteredIds]);

  // ── setFilter: capture / restore pre-search snapshot ───────────────────────

  function setFilter(v: string) {
    const trimmed = v.trim();
    const prevTrimmed = filter.trim();

    if (trimmed !== '' && prevTrimmed === '') {
      // Transitioning from no-filter → active filter: capture snapshot
      preSearchKeysRef.current = expandedKeys;
    } else if (trimmed === '' && prevTrimmed !== '') {
      // Transitioning from active filter → no filter: restore snapshot
      if (preSearchKeysRef.current !== null) {
        setExpandedKeys(preSearchKeysRef.current);
        preSearchKeysRef.current = null;
      }
    }

    setFilterState(v);
  }

  // ── Expand / collapse controls ─────────────────────────────────────────────

  function toggleExpand(id: string) {
    setExpandedKeys(prev => {
      const next = { ...prev };
      if (next[id]) {
        delete next[id];
      } else {
        next[id] = true;
      }
      return next;
    });
  }

  const forceExpand = useCallback((id: string) => {
    setExpandedKeys((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  }, []);

  function expandAll() {
    const all: Record<string, boolean> = {};
    offices.filter(o => !o.softDelete).forEach(o => {
      all[o.id] = true;
    });
    setExpandedKeys(all);
  }

  function collapseAll() {
    setExpandedKeys({});
  }

  // ── Derived: visibleRoots ──────────────────────────────────────────────────

  const visibleRoots = useMemo<OfficeRow[]>(() => {
    const roots = offices.filter(o => !o.softDelete && !o.officeDependencyId);
    return filteredIds ? roots.filter(r => filteredIds.has(r.id)) : roots;
  }, [offices, filteredIds]);

  return {
    expandedKeys,
    toggleExpand,
    forceExpand,
    expandAll,
    collapseAll,
    filter,
    setFilter,
    filteredIds,
    visibleRoots,
  };
}
