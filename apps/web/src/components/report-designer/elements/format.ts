// Report Designer — value formatting + binding resolution (RD-2).
//
// Pure helpers shared by the bound element renderers (field, table, KPI,
// chart, image). No React, no `any`. The server renderer (RD-3) formats with
// its own locale-aware path; this is the *designer preview* formatter.

import {
  isColumnBinding,
  isVariableBinding,
  type ColumnDataType,
  type ColumnMeta,
  type DataBinding,
} from '@ga10/shared';

import type { ElementRenderData, ReportRow } from './types';

/** A formatter hint (`ReportFieldElement.format` / `KpiElement.format`). */
export type FormatHint =
  | 'text'
  | 'number'
  | 'integer'
  | 'currency'
  | 'percent'
  | 'date'
  | 'datetime'
  | 'boolean';

/** True when `s` is a recognised {@link FormatHint}. */
export function isFormatHint(s: string | undefined): s is FormatHint {
  return (
    s === 'text' ||
    s === 'number' ||
    s === 'integer' ||
    s === 'currency' ||
    s === 'percent' ||
    s === 'date' ||
    s === 'datetime' ||
    s === 'boolean'
  );
}

/** Map a {@link ColumnDataType} to a sensible default {@link FormatHint}. */
export function defaultFormatForDataType(t: ColumnDataType): FormatHint {
  switch (t) {
    case 'number':
      return 'number';
    case 'currency':
      return 'currency';
    case 'boolean':
      return 'boolean';
    case 'date':
      return 'date';
    case 'datetime':
      return 'datetime';
    default:
      return 'text';
  }
}

/**
 * Format a raw value for the designer preview given an optional hint. Returns
 * an empty string for nullish values so the canvas shows a blank cell, not
 * `"null"`.
 */
export function formatValue(
  value: unknown,
  hint?: FormatHint,
): string {
  if (value === null || value === undefined) return '';
  switch (hint) {
    case 'integer':
      return formatNumber(value, 0);
    case 'number':
      return formatNumber(value, 2);
    case 'currency':
      return formatCurrency(value);
    case 'percent':
      return formatPercent(value);
    case 'date':
      return formatDate(value, false);
    case 'datetime':
      return formatDate(value, true);
    case 'boolean':
      return formatBoolean(value);
    default:
      return String(value);
  }
}

/** Coerce to a finite number, or `null`. */
function asNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function formatNumber(v: unknown, fractionDigits: number): string {
  const n = asNumber(v);
  if (n === null) return String(v);
  return new Intl.NumberFormat(undefined, {
    minimumFractionDigits: fractionDigits === 0 ? 0 : 0,
    maximumFractionDigits: fractionDigits,
  }).format(n);
}

function formatCurrency(v: unknown): string {
  const n = asNumber(v);
  if (n === null) return String(v);
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'USD',
  }).format(n);
}

function formatPercent(v: unknown): string {
  const n = asNumber(v);
  if (n === null) return String(v);
  return new Intl.NumberFormat(undefined, {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(n);
}

function formatDate(v: unknown, withTime: boolean): string {
  const d =
    v instanceof Date
      ? v
      : typeof v === 'string' || typeof v === 'number'
        ? new Date(v)
        : null;
  if (!d || Number.isNaN(d.getTime())) return String(v);
  return withTime ? d.toLocaleString() : d.toLocaleDateString();
}

function formatBoolean(v: unknown): string {
  if (typeof v === 'boolean') return v ? '✓' : '�—';
  if (v === 'true' || v === 1 || v === '1') return '✓';
  if (v === 'false' || v === 0 || v === '0') return '�—';
  return String(v);
}

/**
 * Resolve the *raw* value a {@link DataBinding} points at, given the render
 * data. A column binding reads `detailRow` (when in the bound data source's
 * detail band) or the first row of that source as a designer fallback; a
 * variable binding reads the resolved `variableValues` table.
 *
 * Returns `undefined` when nothing is bound / resolvable yet — the renderer
 * then shows its placeholder.
 */
export function resolveBindingValue(
  binding: DataBinding,
  data: ElementRenderData,
): unknown {
  if (isVariableBinding(binding)) {
    const v = data.variableValues[binding.variable];
    return v === undefined ? undefined : v;
  }
  if (isColumnBinding(binding)) {
    // Prefer the current detail-band row when the binding targets that source.
    if (
      data.detailRow &&
      (data.detailDataSourceId === undefined ||
        data.detailDataSourceId === binding.dataSourceId)
    ) {
      return data.detailRow[binding.column];
    }
    // Designer fallback: the first sampled row of the bound data source.
    const rows = data.rowsByDataSource[binding.dataSourceId];
    const first = rows?.[0];
    return first ? first[binding.column] : undefined;
  }
  return undefined;
}

/**
 * Find the {@link ColumnMeta} for a column binding, used to pick a default
 * formatter when the element carries no explicit `format`.
 */
export function columnMetaFor(
  binding: DataBinding,
  data: ElementRenderData,
): ColumnMeta | undefined {
  if (!isColumnBinding(binding)) return undefined;
  const cols = data.columnsByDataSource[binding.dataSourceId];
  return cols?.find((c) => c.key === binding.column);
}

/**
 * A short human description of a binding for placeholder text — e.g.
 * `main.full_name` or `${total}`.
 */
export function describeBinding(binding: DataBinding): string {
  if (isVariableBinding(binding)) return `\${${binding.variable}}`;
  if (isColumnBinding(binding)) {
    return `${binding.dataSourceId}.${binding.column}`;
  }
  return '';
}

/**
 * Interpolate `{{column}}` tokens in a label's text against a row. Unknown
 * tokens are left as-is so the designer surfaces the typo. Used by the label
 * renderer when its host band has a data source.
 */
export function interpolateTokens(
  text: string,
  row: ReportRow | undefined,
): string {
  if (!row) return text;
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (whole, key: string) => {
    const value = row[key];
    return value === undefined || value === null
      ? whole
      : String(value);
  });
}
