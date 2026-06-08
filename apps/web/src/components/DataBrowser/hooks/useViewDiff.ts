'use client';

import { useMemo } from 'react';
import type { FilterGroup } from '../types';

// useViewDiff (SV9) — counts how the current browser state diverges from the
// active saved/system view, so the active-view chip can show a diff dot +
// "N unsaved changes" tooltip. Pure: it compares two normalized snapshots, so
// the caller decides how to build a snapshot from whatever state shape it holds
// (legacy `filters` record or `filterGroups`). Granularity follows Spec B PD6:
// 1 per field — sort = 1, each hidden-column toggle = 1, each filter group
// changed/added/removed = 1, an active search = 1.

export interface ViewSnapshot {
  search: string;
  sort: { field: string; dir: 'asc' | 'desc' } | null;
  filterGroups: FilterGroup[];
  hiddenColumns: string[];
}

export interface ViewDiff {
  total: number;
  filters: number;
  sort: number;
  columns: number;
  search: number;
}

/** Stable identity for a filter group, ignoring condition `id` and order. */
function groupKey(g: FilterGroup): string {
  const conditions = g.conditions.map((c) => `${c.field}${c.op}${c.value}`).sort();
  return `${g.operator}${conditions.join('')}`;
}

export function computeViewDiff(current: ViewSnapshot, saved: ViewSnapshot | null): ViewDiff | null {
  if (!saved) return null;

  const search = current.search.trim() === saved.search.trim() ? 0 : 1;
  const sort = JSON.stringify(current.sort ?? null) === JSON.stringify(saved.sort ?? null) ? 0 : 1;

  const currentHidden = new Set(current.hiddenColumns);
  const savedHidden = new Set(saved.hiddenColumns);
  let columns = 0;
  for (const key of new Set([...currentHidden, ...savedHidden])) {
    if (currentHidden.has(key) !== savedHidden.has(key)) columns++;
  }

  const currentGroups = current.filterGroups.map(groupKey);
  const savedGroups = saved.filterGroups.map(groupKey);
  const len = Math.max(currentGroups.length, savedGroups.length);
  let filters = 0;
  for (let i = 0; i < len; i++) {
    if (currentGroups[i] !== savedGroups[i]) filters++;
  }

  const total = search + sort + columns + filters;
  if (total === 0) return null;
  return { total, filters, sort, columns, search };
}

export function useViewDiff(current: ViewSnapshot, saved: ViewSnapshot | null): ViewDiff | null {
  const key = JSON.stringify([current, saved]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` is the serialized input and fully captures `current`/`saved`
  return useMemo(() => computeViewDiff(current, saved), [key]);
}
