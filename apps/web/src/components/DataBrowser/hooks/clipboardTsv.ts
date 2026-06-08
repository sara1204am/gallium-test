import type { BrowserColumn, Row } from '../types';

/** Replace tabs/newlines in a cell so they don't break TSV column/row alignment. */
function sanitizeCell(value: unknown): string {
  return String(value ?? '').replace(/[\t\n\r]+/g, ' ');
}

/**
 * Serialize rows to TSV: a header row from the visible columns' `header`,
 * followed by one tab-separated line per row (values read by `col.key`).
 * Tabs/newlines inside values are collapsed to spaces.
 */
export function rowsToTsv<R extends Row>(rows: R[], cols: BrowserColumn<R>[]): string {
  const header = cols.map((c) => sanitizeCell(c.header)).join('\t');
  const body = rows.map((row) => cols.map((c) => sanitizeCell(row[c.key])).join('\t'));
  return [header, ...body].join('\n');
}
