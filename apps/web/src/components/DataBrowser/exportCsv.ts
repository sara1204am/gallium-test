import type { ColumnDef, Row } from './types';
import { cellExportValue } from './exportValue';

function escapeCsv(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportToCsv(filename: string, columns: ColumnDef[], rows: Row[]) {
  const visibleCols = columns.filter((c) => !c.hidden);
  const header = visibleCols.map((c) => escapeCsv(c.header)).join(',');
  const body = rows.map((row) =>
    visibleCols.map((c) => escapeCsv(cellExportValue(c, row))).join(','),
  );
  const csv = [header, ...body].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
