// Server-side .xlsx reading on top of `exceljs` (replaces the unmaintained
// `xlsx`/SheetJS package, which carried unpatched high-severity advisories — see
// docs/quality-audit-2026-06-27.md F1). exceljs is async, so consumers awaiting
// these helpers become async too.
//
// Mirrors the worker's exceljs usage in
// apps/worker/src/jobs/data-import-validate.job.ts.
import ExcelJS from 'exceljs';

export type CellPrimitive = string | number | boolean | null;

/** Load a workbook from an in-memory buffer. */
export async function loadWorkbook(buf: Buffer): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  // exceljs' load() is typed against the legacy `Buffer` (no generic); Node 22's
  // `Buffer<ArrayBufferLike>` is runtime-compatible, so bridge the type only.
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  return wb;
}

/** Flatten an exceljs cell value to a JSON-friendly primitive. */
function cellToValue(value: ExcelJS.CellValue): CellPrimitive {
  if (value == null) return null;
  // Date cells → YYYY-MM-DD. These import/preview flows are date-oriented
  // (contacts, beneficiaries), so the time component is intentionally dropped.
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    // Rich text, hyperlink, or formula cell.
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((t) => t.text).join('');
    }
    if ('text' in value && value.text != null) return String(value.text);
    if ('result' in value) return cellToValue(value.result as ExcelJS.CellValue);
    return String(value);
  }
  return value as CellPrimitive;
}

/**
 * Convert the first row to headers and every subsequent row to an object keyed
 * by header — the `XLSX.utils.sheet_to_json(ws, { defval })` equivalent.
 * Empty-header columns are skipped. A sheet with only a header row yields `[]`.
 */
export function worksheetToObjects(
  ws: ExcelJS.Worksheet,
  opts: { defval: CellPrimitive } = { defval: null },
): Record<string, CellPrimitive>[] {
  const headers: string[] = [];
  ws.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => {
    headers[col] = String(cellToValue(cell.value) ?? '').trim();
  });

  const out: Record<string, CellPrimitive>[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const obj: Record<string, CellPrimitive> = {};
    for (let col = 1; col < headers.length; col++) {
      const key = headers[col];
      if (!key) continue;
      const v = cellToValue(row.getCell(col).value);
      obj[key] = v ?? opts.defval;
    }
    out.push(obj);
  }
  return out;
}

/** Worksheet names in workbook order. */
export function sheetNames(wb: ExcelJS.Workbook): string[] {
  return wb.worksheets.map((w) => w.name);
}
