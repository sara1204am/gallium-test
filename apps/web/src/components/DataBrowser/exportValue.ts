import type { ColumnDef, Row } from './types';

/** Read a nested value by dot-path (e.g. `office.name`). */
export function getNestedValue(row: Row, key: string): unknown {
  if (key.indexOf('.') === -1) return row[key];
  return key.split('.').reduce<unknown>((acc, part) => {
    if (acc === null || acc === undefined || typeof acc !== 'object') return undefined;
    return (acc as Record<string, unknown>)[part];
  }, row);
}

/**
 * Resolve a column's exportable value for a row. Prefers the column's
 * `exportValue` accessor (needed when `render` returns a React node that cannot
 * be serialized), then falls back to the raw (possibly nested) cell value.
 */
export function cellExportValue(col: ColumnDef, row: Row): unknown {
  if (col.exportValue) return col.exportValue(row);
  return getNestedValue(row, col.key);
}
