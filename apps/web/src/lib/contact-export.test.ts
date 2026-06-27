import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import type { AddressBookRow } from '@/server/repositories/address-book.repository';
import { exportContacts, exportTemplate } from './contact-export';

function fakeRow(over: Partial<AddressBookRow> = {}): AddressBookRow {
  return {
    id: 'c1',
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    phone: '+34123',
    organization: 'Analytical',
    address: null,
    contactTypeCt: null,
    jobCt: null,
    officeId: 'o1',
    notes: null,
    tags: ['vip'],
    consentGiven: true,
    consentDate: null,
    languagePref: 'en',
    followUpAt: null,
    lastContactedAt: null,
    aiScore: null,
    status: 'active',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    // Fields only used by the vcf path; cast covers the rest of the row shape.
    ...over,
  } as AddressBookRow;
}

describe('exportContacts xlsx (exceljs)', () => {
  it('writes a workbook whose header + first data row round-trip back', async () => {
    const { content, mimeType, filename } = await exportContacts([fakeRow()], 'xlsx');
    expect(mimeType).toContain('spreadsheetml');
    expect(filename).toBe('contacts.xlsx');

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(content as unknown as ArrayBuffer);
    const ws = wb.worksheets[0]!;
    const header = (ws.getRow(1).values as unknown[]).filter(Boolean);
    expect(header).toContain('firstName');
    expect(header).toContain('email');
    // Row 2 carries the contact's values.
    const flat = (ws.getRow(2).values as unknown[]).map((v) => String(v ?? ''));
    expect(flat).toContain('Ada');
    expect(flat).toContain('ada@example.com');
  });
});

describe('exportTemplate xlsx (exceljs)', () => {
  it('writes a header-only template', async () => {
    const { content, filename } = await exportTemplate('xlsx');
    expect(filename).toBe('contacts_template.xlsx');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(content as unknown as ArrayBuffer);
    const ws = wb.worksheets[0]!;
    expect(ws.rowCount).toBe(1);
    expect((ws.getRow(1).values as unknown[]).filter(Boolean)).toContain('firstName');
  });
});
