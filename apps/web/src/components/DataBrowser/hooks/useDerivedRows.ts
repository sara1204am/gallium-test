'use client';

import { useMemo } from 'react';
import type { FilterGroup, Row } from '../types';

// ─── Filter group evaluation (client-side post-filter) ────────────────────────

/**
 * Ordering comparison for range filter conditions.
 *
 * Returns >0 when `raw` sorts after `value`, <0 when before, 0 when equal.
 * Numeric when both operands parse as finite numbers; otherwise a locale
 * string compare so the operators still behave on dates and text instead of
 * silently coercing to `NaN` and dropping every row.
 */
export function ordinalCompare(raw: unknown, value: string): number {
  const rawNum = typeof raw === 'number' ? raw : Number(raw);
  const valNum = Number(value);
  const bothNumeric =
    raw !== null &&
    raw !== undefined &&
    raw !== '' &&
    Number.isFinite(rawNum) &&
    Number.isFinite(valNum);
  if (bothNumeric) return rawNum - valNum;
  return String(raw ?? '').localeCompare(value, undefined, { numeric: true });
}

/**
 * Apply the advanced FilterBuilder groups to already-fetched rows.
 *
 * Search and sort are delegated to the server via `fetchData`; only the
 * advanced `filterGroups` are evaluated client-side on top of the server
 * results. Groups are AND-ed together; within a group conditions combine by
 * the group's `operator` (AND/OR).
 */
export function applyFilterGroups<R extends Row>(rows: R[], groups: FilterGroup[]): R[] {
  if (groups.length === 0) return rows;
  return rows.filter((row) =>
    groups.every((group) => {
      if (group.conditions.length === 0) return true;
      const test = (cond: FilterGroup['conditions'][0]) => {
        const raw = row[cond.field];
        const val = String(raw ?? '').toLowerCase();
        const v = cond.value.toLowerCase();
        switch (cond.op) {
          case 'eq':
            return val === v;
          case 'neq':
            return val !== v;
          case 'contains':
            return val.includes(v);
          case 'not_contains':
            return !val.includes(v);
          case 'gt':
            return ordinalCompare(raw, cond.value) > 0;
          case 'gte':
            return ordinalCompare(raw, cond.value) >= 0;
          case 'lt':
            return ordinalCompare(raw, cond.value) < 0;
          case 'lte':
            return ordinalCompare(raw, cond.value) <= 0;
          default:
            return true;
        }
      };
      return group.operator === 'AND'
        ? group.conditions.every(test)
        : group.conditions.some(test);
    }),
  );
}

/** Memoized client-side application of `filterGroups` to fetched rows. */
export function useDerivedRows<R extends Row>(pageRows: R[], filterGroups: FilterGroup[]): R[] {
  return useMemo(() => applyFilterGroups(pageRows, filterGroups), [pageRows, filterGroups]);
}
