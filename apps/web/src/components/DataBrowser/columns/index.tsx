import type { ReactNode } from 'react';
import { formatDate } from '@/lib/format/datetime';
import type { BrowserColumn, Row } from '../types';

// Column-builder helpers. They pre-wire `sortable`/`filterable`/`filterType`/
// `filterOptions`/`exportValue`/`render` so a module's `_browser-schema` declares
// columns by intent instead of repeating the same boilerplate. Every helper
// accepts `overrides` spread last, so any field can be customized per column.

type Option = { label: string; value: string };
type Overrides<R> = Partial<BrowserColumn<R>>;

function stringValue(v: unknown): string {
  return v === null || v === undefined ? '' : String(v);
}

/** Plain text column: sortable + text filter. */
export function textCol<R extends Row>(
  key: string,
  header: string,
  overrides: Overrides<R> = {},
): BrowserColumn<R> {
  return { key, header, sortable: true, filterable: true, filterType: 'text', ...overrides };
}

/** Numeric column: sortable + number filter, right-trimmed export. */
export function numberCol<R extends Row>(
  key: string,
  header: string,
  overrides: Overrides<R> = {},
): BrowserColumn<R> {
  return {
    key,
    header,
    sortable: true,
    filterable: true,
    filterType: 'number',
    exportValue: (row) => {
      const n = Number((row as Record<string, unknown>)[key]);
      return Number.isFinite(n) ? n : '';
    },
    ...overrides,
  };
}

/** Date column: sortable + date-range filter, formatted render + export. */
export function dateCol<R extends Row>(
  key: string,
  header: string,
  overrides: Overrides<R> = {},
): BrowserColumn<R> {
  const fmt = (row: R) => formatDate((row as Record<string, unknown>)[key] as Parameters<typeof formatDate>[0]);
  return {
    key,
    header,
    sortable: true,
    filterable: true,
    filterType: 'date-range',
    render: (_v, row) => fmt(row),
    exportValue: (row) => fmt(row),
    ...overrides,
  };
}

/**
 * Catalog/enum column: select filter (+ optional inline edit) with a label
 * resolver. `labelOf(value)` maps the stored code to its display label.
 */
export function catalogCol<R extends Row>(
  key: string,
  header: string,
  config: {
    options: Option[];
    labelOf: (value: unknown) => string;
    editable?: boolean;
    sortable?: boolean;
  },
  overrides: Overrides<R> = {},
): BrowserColumn<R> {
  const label = (row: R) => config.labelOf((row as Record<string, unknown>)[key]);
  return {
    key,
    header,
    sortable: config.sortable ?? true,
    filterable: true,
    filterType: 'select',
    filterOptions: config.options,
    ...(config.editable ? { editable: true, editType: 'select', editOptions: config.options } : {}),
    render: (_v, row) => label(row) || '—',
    exportValue: (row) => label(row),
    ...overrides,
  };
}

/** Boolean column: Yes/No select filter + render + export. */
export function booleanCol<R extends Row>(
  key: string,
  header: string,
  config: { trueLabel: string; falseLabel: string },
  overrides: Overrides<R> = {},
): BrowserColumn<R> {
  const text = (row: R) => ((row as Record<string, unknown>)[key] ? config.trueLabel : config.falseLabel);
  return {
    key,
    header,
    sortable: true,
    filterable: true,
    filterType: 'boolean',
    filterOptions: [
      { label: config.trueLabel, value: 'true' },
      { label: config.falseLabel, value: 'false' },
    ],
    render: (_v, row) => text(row),
    exportValue: (row) => text(row),
    ...overrides,
  };
}

/** Free-form tag array column: contains filter, joined export, custom render. */
export function tagsCol<R extends Row>(
  key: string,
  header: string,
  config: { render: (row: R) => ReactNode },
  overrides: Overrides<R> = {},
): BrowserColumn<R> {
  return {
    key,
    header,
    // Arrays are not meaningfully sortable; allow a `contains` text filter.
    sortable: false,
    filterable: true,
    filterType: 'text',
    render: (_v, row) => config.render(row),
    exportValue: (row) => {
      const v = (row as Record<string, unknown>)[key];
      return Array.isArray(v) ? v.map(stringValue).join(', ') : stringValue(v);
    },
    ...overrides,
  };
}
