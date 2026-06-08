import * as XLSX from 'xlsx';
import Papa from 'papaparse';
import type { FileEncoding, FileFormat } from '@ga10/shared/schemas/import-registry';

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

export function parseXlsxFile(buf: Buffer): ParserResult {
  const wb = XLSX.read(buf, { type: 'buffer' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    return { rows: [], columns: [], total: 0, parseErrors: [{ line: 0, message: 'Empty workbook' }] };
  }
  const sheet = wb.Sheets[sheetName];
  if (!sheet) {
    return { rows: [], columns: [], total: 0, parseErrors: [{ line: 0, message: 'Sheet not found' }] };
  }
  const rows = XLSX.utils.sheet_to_json<ParsedRow>(sheet, { defval: '' });
  const columns = rows[0] ? Object.keys(rows[0]) : [];
  return { rows, columns, total: rows.length, parseErrors: [] };
}

export function parseContactFile(
  buf: Buffer,
  format: 'csv' | 'xlsx',
  encoding: FileEncoding = 'utf-8',
): ParserResult {
  if (format === 'csv') return parseCsvFile(buf, encoding);
  return parseXlsxFile(buf);
}

export function detectFileFormat(filename: string, mimeType?: string): FileFormat {
  const ext = filename.split('.').pop()?.toLowerCase();
  if (ext === 'xlsx' || ext === 'xls') return 'xlsx';
  if (mimeType?.includes('spreadsheet') || mimeType?.includes('excel')) return 'xlsx';
  return 'csv';
}
