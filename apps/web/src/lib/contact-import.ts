// Contact import parser. Accepts CSV, XLSX, vCard (.vcf), and JSON files and
// normalises them to an array of ImportRow objects that can be passed to the
// bulk-upsert service.
//
// This module is intentionally stateless and synchronous-friendly (xlsx and
// papaparse are both sync for in-memory buffers) so it can run inside a
// Next.js route handler without a worker thread.

import * as XLSX from 'xlsx';
import Papa from 'papaparse';

export type ImportFormat = 'csv' | 'xlsx' | 'vcf' | 'json';

export interface ImportRow {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  organization?: string;
  address?: string;
  contactTypeCt?: string;
  officeId?: string;
  notes?: string;
  tags?: string[];
  languagePref?: string;
}

export interface ParseError {
  line: number;
  message: string;
}

export interface ParseResult {
  rows: ImportRow[];
  total: number;
  parseErrors: ParseError[];
}

// ─── Column header aliases ────────────────────────────────────────────────────
// Maps common header variants (Gmail export, Outlook export, our own CSV) to
// canonical ImportRow field names. Case-insensitive matching applied before
// lookup.

const HEADER_MAP: Record<string, keyof ImportRow> = {
  // canonical
  firstname: 'firstName',
  lastname: 'lastName',
  email: 'email',
  phone: 'phone',
  organization: 'organization',
  address: 'address',
  contacttypect: 'contactTypeCt',
  officeid: 'officeId',
  notes: 'notes',
  tags: 'tags',
  languagepref: 'languagePref',
  // Gmail export variants
  'given name': 'firstName',
  'family name': 'lastName',
  'e-mail 1 - value': 'email',
  'e-mail address': 'email',
  'phone 1 - value': 'phone',
  'business phone': 'phone',
  'organization 1 - name': 'organization',
  company: 'organization',
  'address 1 - formatted': 'address',
  'business street': 'address',
  'group membership': 'tags',
  categories: 'tags',
  // Outlook variants
  'first name': 'firstName',
  'last name': 'lastName',
  'job title': 'contactTypeCt',
};

function canonicalise(header: string): keyof ImportRow | null {
  return HEADER_MAP[header.trim().toLowerCase()] ?? null;
}

function safeName(name: string): { first: string; last: string } {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return { first: parts[0] || '', last: '' };
  return { first: parts[0] || '', last: parts.slice(1).join(' ') };
}

function coerceTags(raw: unknown): string[] | undefined {
  if (!raw) return undefined;
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw === 'string') {
    return raw.split(/[,;|]/).map((t) => t.trim()).filter(Boolean);
  }
  return undefined;
}

// ─── CSV / XLSX shared row normaliser ─────────────────────────────────────────

function normaliseSheetRow(
  rawRow: Record<string, unknown>,
  lineNum: number,
  errors: ParseError[],
): ImportRow | null {
  const mapped: Partial<ImportRow & { name?: string }> = {};

  for (const [key, value] of Object.entries(rawRow)) {
    const canonical = canonicalise(key);
    if (!canonical) {
      // Try "Name" / "Full Name" as a fallback for split-less exports
      if (/^(name|full.?name)$/i.test(key.trim())) {
        (mapped as Record<string, unknown>).name = value;
      }
      continue;
    }
    if (canonical === 'tags') {
      mapped.tags = coerceTags(value);
    } else {
      (mapped as Record<string, unknown>)[canonical] = value != null ? String(value).trim() : undefined;
    }
  }

  // If no explicit first/lastName but there is a "name" field, split it.
  if (!mapped.firstName && !mapped.lastName && (mapped as Record<string, unknown>).name) {
    const { first, last } = safeName(String((mapped as Record<string, unknown>).name));
    mapped.firstName = first;
    mapped.lastName = last;
  }

  if (!mapped.firstName || !mapped.lastName) {
    errors.push({ line: lineNum, message: 'Missing firstName or lastName — row skipped' });
    return null;
  }

  return {
    firstName: mapped.firstName,
    lastName: mapped.lastName,
    email: mapped.email || undefined,
    phone: mapped.phone || undefined,
    organization: mapped.organization || undefined,
    address: mapped.address || undefined,
    contactTypeCt: mapped.contactTypeCt || undefined,
    officeId: mapped.officeId || undefined,
    notes: mapped.notes || undefined,
    tags: mapped.tags,
    languagePref: mapped.languagePref || undefined,
  };
}

// ─── Parsers ──────────────────────────────────────────────────────────────────

function parseCsv(buf: Buffer, encoding: BufferEncoding = 'utf-8'): ParseResult {
  const text = buf.toString(encoding);
  const { data, errors } = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  const parseErrors: ParseError[] = errors.map((e) => ({
    line: e.row ?? 0,
    message: e.message,
  }));

  const rows: ImportRow[] = [];
  for (let i = 0; i < data.length; i++) {
    const rawRow = data[i];
    if (!rawRow) continue;
    const row = normaliseSheetRow(rawRow, i + 2, parseErrors);
    if (row) rows.push(row);
  }

  return { rows, total: data.length, parseErrors };
}

function parseXlsx(buf: Buffer): ParseResult {
  const wb = XLSX.read(buf, { type: 'buffer' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return { rows: [], total: 0, parseErrors: [{ line: 0, message: 'Empty workbook' }] };

  const sheet = wb.Sheets[sheetName];
  if (!sheet) return { rows: [], total: 0, parseErrors: [{ line: 0, message: 'Sheet not found' }] };
  const data = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  const parseErrors: ParseError[] = [];
  const rows: ImportRow[] = [];

  for (let i = 0; i < data.length; i++) {
    const rawRow = data[i];
    if (!rawRow) continue;
    const row = normaliseSheetRow(rawRow, i + 2, parseErrors);
    if (row) rows.push(row);
  }

  return { rows, total: data.length, parseErrors };
}

/**
 * Minimal vCard 3.0 / 4.0 parser. We only extract the fields we store.
 * Full MIME-encoded vCards (e.g. base64 photos) are intentionally ignored
 * since we do not store binary blobs in the contact record.
 */
function parseVcf(buf: Buffer): ParseResult {
  const text = buf.toString('utf-8');
  // Unfold continuation lines (CRLF + SP/HT → nothing)
  const unfolded = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const rows: ImportRow[] = [];
  const parseErrors: ParseError[] = [];

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    if (!card) continue;
    const lineNum = i + 1;

    const get = (prop: string): string | null => {
      // `prop` is always a hardcoded vCard property name ('FN', 'N', 'EMAIL', …)
      // supplied by this module — never user input. Escape it anyway so the
      // pattern stays a literal, linear match (no metachars, no ReDoS).
      const escaped = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
      const re = new RegExp(`^${escaped}(?:;[^:]*)?:(.*)$`, 'im');
      return card.match(re)?.[1]?.trim() ?? null;
    };

    const fnField = get('FN');
    const firstName = fnField?.split(' ')[0] ?? null;
    const lastName = fnField?.split(' ').slice(1).join(' ') ?? null;

    // Prefer structured N: FAMILY;GIVEN;;;
    const nMatch = card.match(/^N(?:;[^:]*)?:([^;]*);([^;]*)/im);
    let finalFirst = firstName;
    let finalLast = lastName;
    if (nMatch) {
      const family = nMatch[1]?.trim() ?? '';
      const given = nMatch[2]?.trim() ?? '';
      if (given) finalFirst = given;
      if (family) finalLast = family;
    }

    if (!finalFirst && !finalLast) {
      parseErrors.push({ line: lineNum, message: `vCard ${i + 1}: no FN or N field — skipped` });
      continue;
    }

    const emailMatch = card.match(/^EMAIL(?:;[^:]*)?:(.+)$/im);
    const telMatch = card.match(/^TEL(?:;[^:]*)?:(.+)$/im);
    const orgMatch = card.match(/^ORG(?:;[^:]*)?:(.+)$/im);
    const noteMatch = card.match(/^NOTE(?:;[^:]*)?:(.+)$/im);
    const adrMatch = card.match(/^ADR(?:;[^:]*)?:([^;]*;[^;]*;([^;]*);([^;]*);([^;]*);([^;]*);([^;]*))/im);

    // Build address from ADR structured field (street;locality;region;postcode;country)
    let address: string | undefined;
    if (adrMatch) {
      const [, , street, locality, region, postcode, country] = adrMatch;
      address = [street, locality, region, postcode, country]
        .map((p) => p?.trim())
        .filter(Boolean)
        .join(', ') || undefined;
    }

    rows.push({
      firstName: finalFirst || '',
      lastName: finalLast || '',
      email: emailMatch?.[1]?.trim() || undefined,
      phone: telMatch?.[1]?.trim() || undefined,
      organization: orgMatch?.[1]?.split(';')[0]?.trim() || undefined,
      notes: noteMatch?.[1]?.replace(/\\n/g, '\n').trim() || undefined,
      address,
    });
  }

  return { rows, total: cards.length, parseErrors };
}

function parseJson(buf: Buffer): ParseResult {
  const parseErrors: ParseError[] = [];
  let data: unknown;
  try {
    data = JSON.parse(buf.toString('utf-8'));
  } catch (e) {
    return { rows: [], total: 0, parseErrors: [{ line: 0, message: `JSON parse error: ${String(e)}` }] };
  }

  if (!Array.isArray(data)) {
    return { rows: [], total: 0, parseErrors: [{ line: 0, message: 'JSON root must be an array' }] };
  }

  const rows: ImportRow[] = [];
  for (let i = 0; i < data.length; i++) {
    if (typeof data[i] !== 'object' || data[i] === null) {
      parseErrors.push({ line: i + 1, message: 'Row is not an object — skipped' });
      continue;
    }
    const row = normaliseSheetRow(data[i] as Record<string, unknown>, i + 1, parseErrors);
    if (row) rows.push(row);
  }

  return { rows, total: data.length, parseErrors };
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function parseContactFile(
  buf: Buffer,
  format: ImportFormat,
  encoding: BufferEncoding = 'utf-8',
): ParseResult {
  switch (format) {
    case 'csv':  return parseCsv(buf, encoding);
    case 'xlsx': return parseXlsx(buf);
    case 'vcf':  return parseVcf(buf);
    case 'json': return parseJson(buf);
  }
}

/** Detect format from MIME type or file extension. Falls back to 'csv'. */
export function detectFormat(filename: string, mimeType?: string): ImportFormat {
  const ext = filename.split('.').pop()?.toLowerCase();
  if (ext === 'xlsx' || ext === 'xls') return 'xlsx';
  if (ext === 'vcf' || ext === 'vcard') return 'vcf';
  if (ext === 'json') return 'json';
  if (mimeType?.includes('spreadsheet') || mimeType?.includes('excel')) return 'xlsx';
  if (mimeType?.includes('vcard')) return 'vcf';
  if (mimeType?.includes('json')) return 'json';
  return 'csv';
}
