import { describe, expect, it, vi } from 'vitest';
import {
  collectAllRows,
  pickExportColumns,
  buildCsv,
  buildXlsx,
  exportContentType,
  EXPORT_ROW_CAP,
  type ExportColumn,
} from './list-export';

interface Row {
  id: number;
  name: string;
}

const columns: ExportColumn<Row>[] = [
  { key: 'id', header: 'ID', value: (r) => r.id },
  { key: 'name', header: 'Name', value: (r) => r.name },
];

// ─── collectAllRows ────────────────────────────────────────────────────────────

describe('collectAllRows', () => {
  it('returns all rows across pages when the cursor runs out', async () => {
    const pages: Record<string, { rows: Row[]; nextCursor?: string }> = {
      '': { rows: [{ id: 1, name: 'a' }], nextCursor: 'c1' },
      c1: { rows: [{ id: 2, name: 'b' }], nextCursor: undefined },
    };
    const fetchPage = vi.fn((cursor?: string) => Promise.resolve(pages[cursor ?? '']!));
    const { rows, capped } = await collectAllRows<Row>(fetchPage);
    expect(rows.map((r) => r.id)).toEqual([1, 2]);
    expect(capped).toBe(false);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it('stops on an empty page even when nextCursor is present', async () => {
    const fetchPage = vi.fn(() => Promise.resolve({ rows: [] as Row[], nextCursor: 'always' }));
    const { rows, capped } = await collectAllRows<Row>(fetchPage);
    expect(rows).toEqual([]);
    expect(capped).toBe(false);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('caps the result and flags capped=true when the cap is reached', async () => {
    // every page returns 2 rows forever; cap at 3 → slice to 3, capped.
    const fetchPage = vi.fn(() =>
      Promise.resolve({ rows: [{ id: 1, name: 'x' }, { id: 2, name: 'y' }], nextCursor: 'more' }),
    );
    const { rows, capped } = await collectAllRows<Row>(fetchPage, 3);
    expect(rows).toHaveLength(3);
    expect(capped).toBe(true);
  });

  it('defaults the cap to EXPORT_ROW_CAP', () => {
    expect(EXPORT_ROW_CAP).toBe(50_000);
  });
});

// ─── pickExportColumns ─────────────────────────────────────────────────────────

describe('pickExportColumns', () => {
  it('returns all columns when nothing is requested', () => {
    expect(pickExportColumns(columns)).toEqual(columns);
    expect(pickExportColumns(columns, [])).toEqual(columns);
  });

  it('returns only requested columns, in requested order', () => {
    const picked = pickExportColumns(columns, ['name', 'id']);
    expect(picked.map((c) => c.key)).toEqual(['name', 'id']);
  });

  it('ignores unknown keys', () => {
    const picked = pickExportColumns(columns, ['name', 'nope']);
    expect(picked.map((c) => c.key)).toEqual(['name']);
  });

  it('falls back to all columns when no requested key matches', () => {
    expect(pickExportColumns(columns, ['none', 'zilch'])).toEqual(columns);
  });
});

// ─── buildCsv ──────────────────────────────────────────────────────────────────

describe('buildCsv', () => {
  it('renders a header row and CRLF-joined body', () => {
    const csv = buildCsv(columns, [{ id: 1, name: 'Ana' }]);
    expect(csv).toBe('ID,Name\r\n1,Ana');
  });

  it('escapes commas, quotes and newlines per RFC 4180', () => {
    const csv = buildCsv(columns, [{ id: 1, name: 'a,b"c\nd' }]);
    expect(csv).toBe('ID,Name\r\n1,"a,b""c\nd"');
  });

  it('renders null/undefined cells as empty strings', () => {
    const cols: ExportColumn<Row>[] = [{ key: 'name', header: 'Name', value: () => null }];
    expect(buildCsv(cols, [{ id: 1, name: 'x' }])).toBe('Name\r\n');
  });
});

// ─── buildXlsx ─────────────────────────────────────────────────────────────────

describe('buildXlsx', () => {
  it('returns a non-empty Buffer (zip/xlsx magic header)', async () => {
    const buf = await buildXlsx(columns, [{ id: 1, name: 'Ana' }]);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBeGreaterThan(0);
    // xlsx is a zip archive → starts with 'PK'
    expect(buf.subarray(0, 2).toString()).toBe('PK');
  });
});

// ─── exportContentType ─────────────────────────────────────────────────────────

describe('exportContentType', () => {
  it('returns the spreadsheet mime for xlsx', () => {
    expect(exportContentType('xlsx')).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
  });

  it('returns text/csv for csv', () => {
    expect(exportContentType('csv')).toBe('text/csv;charset=utf-8;');
  });
});
