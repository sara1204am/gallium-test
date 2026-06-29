import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { parseCsvFile, parseXlsxFile } from './data-import-parser.service';

/** Build an .xlsx buffer from an array of header-keyed row objects. */
async function xlsxBuffer(rows: Record<string, string | number>[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  const headers = Object.keys(rows[0] ?? {});
  ws.addRow(headers);
  for (const r of rows) ws.addRow(headers.map((h) => r[h]));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('parseCsvFile', () => {
  it('parses UTF-8 CSV content', () => {
    const csv = 'firstName,lastName,email\nAlice,Smith,alice@test.com\nBob,Jones,bob@test.com';
    const buf = Buffer.from(csv, 'utf-8');
    const result = parseCsvFile(buf, 'utf-8');
    expect(result.columns).toEqual(['firstName', 'lastName', 'email']);
    expect(result.total).toBe(2);
    expect(result.rows[0]?.firstName).toBe('Alice');
    expect(result.rows[1]?.email).toBe('bob@test.com');
  });

  it('parses Latin-1 encoded CSV content', () => {
    const csv = 'firstName,lastName\nJosé,García\nMaría,Méndez';
    const buf = Buffer.from(csv, 'latin1');
    const result = parseCsvFile(buf, 'latin1');
    expect(result.total).toBe(2);
    expect(result.rows[0]?.firstName).toBe('José');
    expect(result.rows[1]?.lastName).toBe('Méndez');
    expect(result.parseErrors).toHaveLength(0);
  });

  it('returns empty result for empty content', () => {
    const buf = Buffer.from('', 'utf-8');
    const result = parseCsvFile(buf, 'utf-8');
    expect(result.total).toBe(0);
    expect(result.columns).toEqual([]);
    expect(result.rows).toEqual([]);
  });

  it('parses header-only CSV with no data rows — columns come from data rows only', () => {
    const csv = 'firstName,lastName';
    const buf = Buffer.from(csv, 'utf-8');
    const result = parseCsvFile(buf, 'utf-8');
    expect(result.total).toBe(0);
    expect(result.columns).toEqual([]);
  });
});

describe('parseXlsxFile', () => {
  it('parses a basic XLSX workbook', async () => {
    const buf = await xlsxBuffer([
      { name: 'Alice', age: '30' },
      { name: 'Bob', age: '25' },
    ]);

    const result = await parseXlsxFile(buf);
    expect(result.total).toBe(2);
    expect(result.columns).toEqual(['name', 'age']);
    expect(result.rows[0]?.name).toBe('Alice');
    expect(result.rows[1]?.age).toBe('25');
  });

  it('returns an empty result for a workbook with only a header row', async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('Sheet1').addRow(['name', 'age']);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());

    const result = await parseXlsxFile(buf);
    expect(result.total).toBe(0);
    expect(result.columns).toEqual([]);
  });
});
