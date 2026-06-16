// Server-side full-dataset export helpers (CSV/XLSX). Walks every page via the
// cursor loop (capped), projects rows through server-safe column accessors
// (no React), and serializes. Catalog labels etc. are resolved by the caller's
// projection. Reused by each module's `/api/<entity>/export` route.

export type ExportFormat = 'csv' | 'xlsx';

export interface ExportColumn<Row> {
  key: string;
  header: string;
  value: (row: Row) => string | number | boolean | null | undefined;
}

/** Hard ceiling on exported rows; the route logs when it trims. */
export const EXPORT_ROW_CAP = 50_000;

/** Loop the cursor-paged fetcher until exhausted or the cap is reached. */
export async function collectAllRows<Row>(
  fetchPage: (cursor?: string) => Promise<{ rows: Row[]; nextCursor?: string }>,
  cap: number = EXPORT_ROW_CAP,
): Promise<{ rows: Row[]; capped: boolean }> {
  const out: Row[] = [];
  let cursor: string | undefined;
  let guard = 0;
  // guard bounds the loop even if a backend never returns a null cursor.
  while (guard < 10_000) {
    const page = await fetchPage(cursor);
    out.push(...page.rows);
    if (out.length >= cap) return { rows: out.slice(0, cap), capped: true };
    if (!page.nextCursor || page.rows.length === 0) break;
    cursor = page.nextCursor;
    guard += 1;
  }
  return { rows: out, capped: false };
}

/** Keep only requested columns (visible, in their order); fall back to all. */
export function pickExportColumns<Row>(
  all: ExportColumn<Row>[],
  requested?: string[],
): ExportColumn<Row>[] {
  if (!requested || requested.length === 0) return all;
  const byKey = new Map(all.map((c) => [c.key, c]));
  const picked = requested.map((k) => byKey.get(k)).filter((c): c is ExportColumn<Row> => c !== undefined);
  return picked.length > 0 ? picked : all;
}

function cell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function escapeCsv(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n') || value.includes('\r')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildCsv<Row>(columns: ExportColumn<Row>[], rows: Row[]): string {
  const header = columns.map((c) => escapeCsv(c.header)).join(',');
  const body = rows.map((row) => columns.map((c) => escapeCsv(cell(c.value(row)))).join(','));
  return [header, ...body].join('\r\n');
}

export async function buildXlsx<Row>(
  columns: ExportColumn<Row>[],
  rows: Row[],
  sheetName = 'Data',
): Promise<Buffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  ws.addRow(columns.map((c) => c.header));
  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } };
  for (const row of rows) {
    ws.addRow(columns.map((c) => c.value(row) ?? ''));
  }
  columns.forEach((_, i) => {
    ws.getColumn(i + 1).width = 20;
  });
  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export function exportContentType(format: ExportFormat): string {
  return format === 'xlsx'
    ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    : 'text/csv;charset=utf-8;';
}
