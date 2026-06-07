'use client';

import { useEffect, useMemo, useRef, useState, useCallback } from 'react';

export interface LaneGroup<R> {
  value: string;
  items: R[];
}

interface UseLanesResult<R> {
  visibleLanes: LaneGroup<R>[];
  hasMoreLanes: boolean;
  loadMoreLanes: () => void;
  totalLanes: number;
  resetLanes: () => void;
}

/**
 * Client-side lane slicing for Kanban view.
 * Groups rows by `groupBy` field and paginates by `pageSize` lanes.
 * All computation is client-side — no backend changes needed.
 */
export function useLanes<R extends Record<string, unknown>>(
  rows: R[],
  groupBy: string,
  pageSize: number,
): UseLanesResult<R> {
  // Ref to track the previous groupBy/pageSize for reset detection
  const configRef = useRef({ groupBy, pageSize });
  const [visibleLaneCount, setVisibleLaneCount] = useState(pageSize);

  // Reset visible count when rows, groupBy, or pageSize change
  useEffect(() => {
    const prev = configRef.current;
    const changed = prev.groupBy !== groupBy || prev.pageSize !== pageSize;
    configRef.current = { groupBy, pageSize };
    if (changed) {
      setVisibleLaneCount(pageSize);
    }
  }, [rows, groupBy, pageSize]);

  // Compute all lanes from the rows
  const allLanes = useMemo(() => {
    if (!groupBy) return [];
    const map = new Map<string, R[]>();
    for (const row of rows) {
      const key = String(row[groupBy] ?? '');
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(row);
    }
    return Array.from(map.entries()).map(([value, items]) => ({
      value,
      items,
    }));
  }, [rows, groupBy]);

  const hasMoreLanes = allLanes.length > visibleLaneCount;
  const visibleLanes = allLanes.slice(0, visibleLaneCount);

  // Clamp visibleLaneCount if rows changed and lanes reduced
  useEffect(() => {
    if (visibleLaneCount > allLanes.length && allLanes.length > 0) {
      setVisibleLaneCount(allLanes.length);
    }
  }, [allLanes.length, visibleLaneCount]);

  const loadMoreLanes = useCallback(() => {
    setVisibleLaneCount((prev) => prev + pageSize);
  }, [pageSize]);

  const resetLanes = useCallback(() => {
    setVisibleLaneCount(pageSize);
  }, [pageSize]);

  return { visibleLanes, hasMoreLanes, loadMoreLanes, totalLanes: allLanes.length, resetLanes };
}
