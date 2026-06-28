import Papa from 'papaparse';
import type { FileEncoding, FileFormat } from '@ga10/shared/schemas/import-registry';
import { loadWorkbook, worksheetToObjects } from '@/server/xlsx-read';

export type ParsedRow = Record<string, string>;

export interface ParserResult {
  rows: ParsedRow[];
  columns: string[];
  total: number;
  parseErrors: Array<{ line: number; message: string }>;
}

const BUFFER_ENCODINGS: Record<FileEncoding, BufferEncoding> = {
  'utf-8': 'utf-8',
  'latin1': 'latin1',
  'windows-1252': 'latin1',
};

export function parseCsvFile(buf: Buffer, encoding: FileEncoding = 'utf-8'): ParserResult {
  const text = buf.toString(BUFFER_ENCODINGS[encoding]);
  const { data, errors } = Papa.parse<ParsedRow>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  const parseErrors = errors.map((e) => ({
    line: e.row ?? 0,
    message: e.message,
  }));

  const columns = data[0] ? Object.keys(data[0]) : [];
  return { rows: data, columns, total: data.length, parseErrors };
}

export async function parseXlsxFile(buf: Buffer): Promise<ParserResult> {
  const wb = await loadWorkbook(buf);
  const sheet = wb.worksheets[0];
  if (!sheet) {
    return { rows: [], columns: [], total: 0, parseErrors: [{ line: 0, message: 'Empty workbook' }] };
  }
  // Stringify cell values to honour the `Record<string, string>` row contract.
  const rows: ParsedRow[] = worksheetToObjects(sheet, { defval: '' }).map((row) => {
    const out: ParsedRow = {};
    for (const [k, v] of Object.entries(row)) out[k] = v == null ? '' : String(v);
    return out;
  });
  const columns = rows[0] ? Object.keys(rows[0]) : [];
  return { rows, columns, total: rows.length, parseErrors: [] };
}

export async function parseContactFile(
  buf: Buffer,
  format: 'csv' | 'xlsx',
  encoding: FileEncoding = 'utf-8',
): Promise<ParserResult> {
  if (format === 'csv') return parseCsvFile(buf, encoding);
  return parseXlsxFile(buf);
}

export function detectFileFormat(filename: string, mimeType?: string): FileFormat {
  const ext = filename.split('.').pop()?.toLowerCase();
  if (ext === 'xlsx' || ext === 'xls') return 'xlsx';
  if (mimeType?.includes('spreadsheet') || mimeType?.includes('excel')) return 'xlsx';
  return 'csv';
}
