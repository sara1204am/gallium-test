// Mutation-killing tests for contact-export.ts. Targets the gmail-csv /
// outlook-csv / vcf row builders and the field extractors (fullName trim,
// primaryPhone/primaryEmail/organization/jobCt/address/notes `?? ''`).
// Asserts EXACT output so the surviving mutants (trim removal, `?? '' → && ''`,
// '' string literals, conditionals) fail.

import { describe, it, expect } from 'vitest';
import type { AddressBookRow } from '@/server/repositories/address-book.repository';
import { exportContacts } from './contact-export';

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
    ...over,
  } as AddressBookRow;
}

const decode = (content: Buffer) => content.toString('utf-8');
const rows = (csv: string) => csv.split('\r\n');

// ─── fullName trim (L23) ────────────────────────────────────────────────────
// Drives gmail's "Name" column which is the only direct surface of fullName().

describe('fullName trim', () => {
  it('drops the trailing space when lastName is empty (Name = "Ada" not "Ada ")', async () => {
    const { content } = await exportContacts(
      [fakeRow({ firstName: 'Ada', lastName: '' })],
      'gmail-csv',
    );
    const [, dataLine] = rows(decode(content));
    // First Gmail column is Name. With lastName='' a non-trimmed build emits
    // "Ada " (with trailing space, which papaparse would NOT quote).
    expect(dataLine!.startsWith('Ada,')).toBe(true);
    expect(dataLine!.startsWith('Ada ,')).toBe(false);
  });
});

// ─── gmail-csv (L23, L30-31, L36, L82/84/86-90) ─────────────────────────────

describe('exportContacts gmail-csv', () => {
  const GMAIL_HEADER =
    'Name,Given Name,Family Name,E-mail 1 - Type,E-mail 1 - Value,' +
    'Phone 1 - Type,Phone 1 - Value,Organization 1 - Name,Organization 1 - Title,' +
    'Address 1 - Type,Address 1 - Formatted,Notes,Group Membership';

  it('emits the exact header + a fully-populated row', async () => {
    const { content, mimeType, filename } = await exportContacts(
      [
        fakeRow({
          firstName: 'Ada',
          lastName: 'Lovelace',
          email: 'ada@example.com',
          phone: '+34123',
          organization: 'Analytical',
          jobCt: 'Engineer',
          address: '12 Baker St',
          notes: 'a note',
          tags: ['vip', 'lead'],
        }),
      ],
      'gmail-csv',
    );
    expect(mimeType).toBe('text/csv; charset=utf-8');
    expect(filename).toBe('contacts_gmail.csv');

    const [header, data] = rows(decode(content));
    expect(header).toBe(GMAIL_HEADER);
    // Every column, in order. Constant 'Work' literals + non-null ?? '' values.
    expect(data).toBe(
      'Ada Lovelace,Ada,Lovelace,Work,ada@example.com,Work,+34123,' +
        'Analytical,Engineer,Work,12 Baker St,a note,"vip, lead"',
    );
  });

  it('emits empty cells for null optional fields (?? "" not && "")', async () => {
    const { content } = await exportContacts(
      [
        fakeRow({
          firstName: 'Ada',
          lastName: 'Lovelace',
          email: null,
          phone: null,
          organization: null,
          jobCt: null,
          address: null,
          notes: null,
          tags: [],
        }),
      ],
      'gmail-csv',
    );
    const [, data] = rows(decode(content));
    // Name, Given, Family present; Type literals 'Work' stay; value/org/title/
    // address/notes/group all empty.
    expect(data).toBe('Ada Lovelace,Ada,Lovelace,Work,,Work,,,,Work,,,');
  });
});

// ─── outlook-csv (L82/84/86-90 equivalents, L100-108) ───────────────────────

describe('exportContacts outlook-csv', () => {
  const OUTLOOK_HEADER =
    'First Name,Last Name,Company,Job Title,E-mail Address,' +
    'Business Phone,Business Street,Notes,Categories';

  it('emits the exact header + a fully-populated row', async () => {
    const { content, mimeType, filename } = await exportContacts(
      [
        fakeRow({
          firstName: 'Ada',
          lastName: 'Lovelace',
          email: 'ada@example.com',
          phone: '+34123',
          organization: 'Analytical',
          jobCt: 'Engineer',
          address: '12 Baker St',
          notes: 'a note',
          tags: ['vip', 'lead'],
        }),
      ],
      'outlook-csv',
    );
    expect(mimeType).toBe('text/csv; charset=utf-8');
    expect(filename).toBe('contacts_outlook.csv');

    const [header, data] = rows(decode(content));
    expect(header).toBe(OUTLOOK_HEADER);
    expect(data).toBe(
      'Ada,Lovelace,Analytical,Engineer,ada@example.com,+34123,' +
        '12 Baker St,a note,"vip, lead"',
    );
  });

  it('emits empty cells for null optional fields', async () => {
    const { content } = await exportContacts(
      [
        fakeRow({
          firstName: 'Ada',
          lastName: 'Lovelace',
          email: null,
          phone: null,
          organization: null,
          jobCt: null,
          address: null,
          notes: null,
          tags: [],
        }),
      ],
      'outlook-csv',
    );
    const [, data] = rows(decode(content));
    expect(data).toBe('Ada,Lovelace,,,,,,,');
  });
});

// ─── vcf (L102-107, L122-145, L164-185) ─────────────────────────────────────

describe('exportContacts vcf', () => {
  it('emits exact vCard lines for a fully-populated row', async () => {
    const { content, mimeType, filename } = await exportContacts(
      [
        fakeRow({
          id: 'c1',
          firstName: 'Ada',
          lastName: 'Lovelace',
          email: 'ada@example.com',
          phone: '+34123',
          organization: 'Analytical',
          jobCt: 'Engineer',
          address: '12 Baker St',
          notes: 'a note',
        }),
      ],
      'vcf',
    );
    expect(mimeType).toBe('text/vcard; charset=utf-8');
    expect(filename).toBe('contacts.vcf');

    const lines = decode(content).split('\r\n');
    expect(lines).toContain('BEGIN:VCARD');
    expect(lines).toContain('VERSION:3.0');
    expect(lines).toContain('UID:urn:gallium:contact:c1');
    expect(lines).toContain('N:Lovelace;Ada;;;');
    expect(lines).toContain('FN:Ada Lovelace');
    expect(lines).toContain('ORG:Analytical');
    expect(lines).toContain('TITLE:Engineer');
    // Legacy primary email/phone → coerced with primary:true (no type) → PREF.
    expect(lines).toContain('EMAIL;TYPE=PREF:ada@example.com');
    expect(lines).toContain('TEL;TYPE=PREF:+34123');
    expect(lines).toContain('ADR;TYPE=WORK:;;12 Baker St;;;;');
    expect(lines).toContain('NOTE:a note');
    expect(lines).toContain('END:VCARD');
  });

  it('omits optional lines for a minimal row', async () => {
    const { content } = await exportContacts(
      [
        fakeRow({
          id: 'c2',
          firstName: 'Bob',
          lastName: 'Smith',
          email: null,
          phone: null,
          organization: null,
          jobCt: null,
          address: null,
          notes: null,
        }),
      ],
      'vcf',
    );
    const text = decode(content);
    const lines = text.split('\r\n');
    expect(lines).toContain('N:Smith;Bob;;;');
    expect(lines).toContain('FN:Bob Smith');
    // Optional properties absent when the source fields are null.
    expect(text).not.toContain('ORG:');
    expect(text).not.toContain('TITLE:');
    expect(text).not.toContain('EMAIL');
    expect(text).not.toContain('TEL');
    expect(text).not.toContain('ADR');
    expect(text).not.toContain('NOTE:');
  });
});
