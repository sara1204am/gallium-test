// [WIZ-EPIC]
import { withAuth } from '@/server/http/with-auth';
import type { AuthedHandlerContext } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_PREVIEW_ROWS = 500;

// ── Helpers ───────────────────────────────────────────────────────────────────

function normaliseRow(
  raw: Record<string, unknown>,
  allKeys: string[],
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const k of allKeys) {
    let v = raw[k] ?? null;
    // Normalise decimal comma → dot for numbers
    if (typeof v === 'string') {
      const noComma = v.replace(/(\d),(\d)/g, '$1.$2');
      if (noComma !== v && !Number.isNaN(Number(noComma))) {
        v = Number(noComma);
      }
    }
    row[k] = v;
  }
  return row;
}

function inferType(values: unknown[]): 'number' | 'date' | 'boolean' | 'text' {
  const sample = values.filter((v) => v !== null && v !== undefined && v !== '').slice(0, 20);
  if (sample.length === 0) return 'text';
  const dateRe = /^\d{4}-\d{2}-\d{2}$|^\d{2}\/\d{2}\/\d{4}$/;
  if (sample.every((v) => dateRe.test(String(v)))) return 'date';
  if (sample.every((v) => !Number.isNaN(Number(v)))) return 'number';
  if (sample.every((v) => v === true || v === false || v === 'true' || v === 'false')) return 'boolean';
  return 'text';
}

function sheetToRows(ws: XLSX.WorkSheet, useHeader: boolean): {
  columns: string[];
  rows: Record<string, unknown>[];
  warnings: string[];
} {
  const warnings: string[] = [];
  const rawArr = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
    header: useHeader ? undefined : 1,
    defval: null,
    raw: false,
  }) as Record<string, unknown>[];

  const nonEmpty = rawArr.filter((r) => Object.values(r).some((v) => v !== null && v !== ''));
  const omitted = rawArr.length - nonEmpty.length;
  if (omitted > 0) warnings.push(`${omitted} fila(s) vacías omitidas`);

  if (nonEmpty.length === 0) return { columns: [], rows: [], warnings };

  // Union of all keys
  const allKeys = [...new Set(nonEmpty.flatMap((r) => Object.keys(r)))];
  const rows = nonEmpty.slice(0, MAX_PREVIEW_ROWS).map((r) => normaliseRow(r, allKeys));

  return { columns: allKeys, rows, warnings };
}

// ── Route ────────────────────────────────────────────────────────────────────

export const POST = withAuth(async (c: AuthedHandlerContext) => {
  const form = await c.req.formData();
  const file = form.get('file') as File | null;
  const sheetName = (form.get('sheet') as string | null) ?? undefined;

  if (!file) {
    return json({ error: 'No file provided' }, 400);
  }
  if (file.size > MAX_FILE_BYTES) {
    return json({ error: 'File too large (max 10 MB)' }, 413);
  }

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const buffer = Buffer.from(await file.arrayBuffer());
  const warnings: string[] = [];

  // ── CSV ────────────────────────────────────────────────────────────────────
  if (ext === 'csv') {
    const text = buffer.toString('utf-8');
    const result = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: true,
      transformHeader: (h) => h.trim(),
    });

    if (result.errors.length > 0) {
      const msg = result.errors[0]?.message ?? 'CSV parse error';
      return json({ error: msg }, 422);
    }

    const rawRows = result.data as Record<string, unknown>[];
    const allKeys = [...new Set(rawRows.flatMap((r) => Object.keys(r)))];
    const rows = rawRows.slice(0, MAX_PREVIEW_ROWS).map((r) => normaliseRow(r, allKeys));

    return json({
      sheets: [file.name],
      selectedSheet: file.name,
      columns: allKeys,
      rows,
      totalRows: rawRows.length,
      warnings,
    });
  }

  // ── XLSX / XLS ─────────────────────────────────────────────────────────────
  if (ext === 'xlsx' || ext === 'xls') {
    const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const sheets = wb.SheetNames;

    if (sheets.length === 0) {
      return json({ error: 'El archivo no contiene hojas' }, 422);
    }

    const selected = sheetName && sheets.includes(sheetName) ? sheetName : sheets[0]!;
    const ws = wb.Sheets[selected];
    if (!ws) return json({ error: `Hoja "${selected}" no encontrada` }, 422);

    const { columns, rows, warnings: sheetWarnings } = sheetToRows(ws, true);
    warnings.push(...sheetWarnings);

    // Total rows (without preview limit)
    const totalRows = (XLSX.utils.sheet_to_json(ws, { header: 1 }) as unknown[]).length - 1;

    return json({
      sheets,
      selectedSheet: selected,
      columns,
      rows,
      totalRows: Math.max(0, totalRows),
      warnings: warnings.length > 0 ? warnings : undefined,
    });
  }

  return json({ error: `Formato no soportado: .${ext}` }, 415);
}, { csrf: false });
