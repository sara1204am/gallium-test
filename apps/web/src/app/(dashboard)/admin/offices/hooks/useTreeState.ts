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
  /** Deepest non-deleted node depth (roots = 0). 0 ⇒ flat tree (no levels). */
  maxDepth: number;
  /** Current uniform depth driving the stepper (0 = collapsed, maxDepth = all). */
  level: number;
  /** Whether the tree currently matches `level` exactly (false ⇒ custom state). */
  levelExact: boolean;
  /** Expand the whole tree to exactly `level` levels (0 = collapse to roots). */
  expandToLevel: (level: number) => void;
  /** Expand (true) / collapse (false) an entire branch rooted at `id`. */
  expandSubtree: (id: string, expand: boolean) => void;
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
  // `level` = the current uniform depth driving the stepper (0 = collapsed,
  // maxDepth = fully expanded). `levelExact` = whether the tree currently matches
  // that level exactly (false after a manual toggle / subtree expand → shows "—").
  const [level, setLevel] = useState(0);
  const [levelExact, setLevelExact] = useState(false);

  /** Deepest non-deleted node depth (roots = 0). Drives the level control's range. */
  const maxDepth = useMemo(() => {
    const byId = new Map(offices.map((o) => [o.id, o]));
    const cache = new Map<string, number>();
    const depthOf = (id: string): number => {
      const cached = cache.get(id);
      if (cached !== undefined) return cached;
      const o = byId.get(id);
      const pid = o?.officeDependencyId;
      const d = o && pid && byId.has(pid) ? depthOf(pid) + 1 : 0;
      cache.set(id, d);
      return d;
    };
    let max = 0;
    for (const o of offices) if (!o.softDelete) max = Math.max(max, depthOf(o.id));
    return max;
  }, [offices]);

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
    setLevelExact(false); // manual toggle ⇒ tree no longer matches a uniform level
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
    setLevelExact(false);
    setExpandedKeys((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  }, []);

  function expandAll() {
    const all: Record<string, boolean> = {};
    offices.filter(o => !o.softDelete).forEach(o => {
      all[o.id] = true;
    });
    setExpandedKeys(all);
    setLevel(maxDepth);
    setLevelExact(true);
  }

  function collapseAll() {
    setExpandedKeys({});
    setLevel(0);
    setLevelExact(true);
  }

  /** Expand the whole tree to exactly `lvl` levels (0 ⇒ collapse to roots,
   *  maxDepth ⇒ fully expanded). Clamped to [0, maxDepth]. Reuses initExpandedKeys. */
  const expandToLevel = useCallback(
    (lvl: number) => {
      const clamped = Math.max(0, Math.min(lvl, maxDepth));
      setExpandedKeys(initExpandedKeys(offices, clamped));
      setLevel(clamped);
      setLevelExact(true);
    },
    [offices, maxDepth],
  );

  /** Expand (true) or collapse (false) an entire branch rooted at `id`. */
  const expandSubtree = useCallback(
    (id: string, expand: boolean) => {
      const ids: string[] = [];
      const collect = (pid: string) => {
        for (const o of offices) {
          if (o.officeDependencyId === pid && !o.softDelete) {
            ids.push(o.id);
            collect(o.id);
          }
        }
      };
      collect(id);
      setLevelExact(false);
      setExpandedKeys((prev) => {
        const next = { ...prev };
        if (expand) {
          next[id] = true;
          for (const d of ids) next[d] = true;
        } else {
          delete next[id];
          for (const d of ids) delete next[d];
        }
        return next;
      });
    },
    [offices],
  );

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
    maxDepth,
    level,
    levelExact,
    expandToLevel,
    expandSubtree,
    filter,
    setFilter,
    filteredIds,
    visibleRoots,
  };
}
