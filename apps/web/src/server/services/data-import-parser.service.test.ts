import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { parseCsvFile, parseXlsxFile } from './data-import-parser.service';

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
  it('parses a basic XLSX workbook', () => {
    const wb = XLSX.utils.book_new();
    const data = [
      { name: 'Alice', age: '30' },
      { name: 'Bob', age: '25' },
    ];
    const ws = XLSX.utils.json_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const result = parseXlsxFile(buf);
    expect(result.total).toBe(2);
    expect(result.columns).toEqual(['name', 'age']);
    expect(result.rows[0]?.name).toBe('Alice');
    expect(result.rows[1]?.age).toBe('25');
  });
});
