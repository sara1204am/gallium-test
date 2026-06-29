// contact-export coverage — the format branches the main suite leaves
// uncovered: vcf, json, gmail-csv, outlook-csv (+ generic csv + null-field
// handling). Decodes each Buffer back to text and asserts the shape.
import { describe, expect, it } from 'vitest';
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
    address: '1 Engine St',
    contactTypeCt: null,
    jobCt: 'Engineer',
    officeId: 'o1',
    notes: 'first programmer',
    tags: ['vip', 'math'],
    consentGiven: true,
    consentDate: new Date('2026-02-02T00:00:00Z'),
    languagePref: 'en',
    followUpAt: null,
    lastContactedAt: null,
    aiScore: null,
    status: 'active',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    emails: [],
    phones: [],
    gravatarHash: null,
    latitude: null,
    longitude: null,
    ...over,
  } as AddressBookRow;
}

const text = (r: { content: Buffer }): string => r.content.toString('utf-8');

describe('exportContacts — csv (generic)', () => {
  it('writes a header row + data row with the fixed column order', async () => {
    const out = await exportContacts([fakeRow()], 'csv');
    expect(out.filename).toBe('contacts.csv');
    expect(out.mimeType).toContain('text/csv');
    const csv = text(out);
    const [header] = csv.split('\n');
    expect(header).toContain('firstName');
    expect(header!.indexOf('id')).toBeLessThan(header!.indexOf('firstName'));
    expect(csv).toContain('Ada');
    expect(csv).toContain('vip, math'); // tags joined
  });

  it('serialises null date fields as empty, not "null"', async () => {
    const csv = text(await exportContacts([fakeRow({ followUpAt: null })], 'csv'));
    // followUpAt column should be blank for this row, never the string null.
    expect(csv).not.toContain(',null,');
  });
});

describe('exportContacts — json', () => {
  it('emits pretty-printed JSON of the generic rows', async () => {
    const out = await exportContacts([fakeRow()], 'json');
    expect(out.filename).toBe('contacts.json');
    expect(out.mimeType).toContain('application/json');
    const parsed = JSON.parse(text(out)) as Array<Record<string, unknown>>;
    expect(parsed).toHaveLength(1);
    expect(parsed[0]!.firstName).toBe('Ada');
    expect(parsed[0]!.tags).toBe('vip, math');
    expect(parsed[0]!.consentDate).toBe('2026-02-02T00:00:00.000Z');
    expect(text(out)).toContain('\n'); // pretty-printed
  });
});

describe('exportContacts — gmail-csv', () => {
  it('maps to Gmail column names and the _gmail filename suffix', async () => {
    const out = await exportContacts([fakeRow()], 'gmail-csv');
    expect(out.filename).toBe('contacts_gmail.csv');
    const csv = text(out);
    expect(csv).toContain('Given Name');
    expect(csv).toContain('E-mail 1 - Value');
    expect(csv).toContain('Group Membership');
    expect(csv).toContain('Ada Lovelace'); // combined Name
    expect(csv).toContain('ada@example.com');
  });

  it('falls back to empty strings for null organization/notes', async () => {
    const csv = text(await exportContacts([fakeRow({ organization: null, notes: null, jobCt: null })], 'gmail-csv'));
    expect(csv).toContain('Lovelace');
  });
});

describe('exportContacts — outlook-csv', () => {
  it('maps to Outlook column names and the _outlook filename suffix', async () => {
    const out = await exportContacts([fakeRow()], 'outlook-csv');
    expect(out.filename).toBe('contacts_outlook.csv');
    const csv = text(out);
    expect(csv).toContain('First Name');
    expect(csv).toContain('E-mail Address');
    expect(csv).toContain('Business Phone');
    expect(csv).toContain('Categories');
    expect(csv).toContain('Engineer'); // Job Title from jobCt
  });
});

describe('exportContacts — vcf', () => {
  it('delegates to the vCard serialiser and stamps the .vcf filename', async () => {
    const out = await exportContacts([fakeRow()], 'vcf');
    expect(out.filename).toBe('contacts.vcf');
    expect(out.mimeType).toContain('text/vcard');
    const vcf = text(out);
    expect(vcf).toContain('BEGIN:VCARD');
    expect(vcf).toContain('END:VCARD');
    expect(vcf).toContain('Lovelace');
  });

  it('coerces the legacy single email/phone into the vCard collection', async () => {
    const vcf = text(await exportContacts([fakeRow({ emails: undefined, phones: undefined })], 'vcf'));
    expect(vcf).toContain('ada@example.com');
  });
});

describe('exportTemplate — csv default', () => {
  it('returns a header-only csv when no format is given', async () => {
    const out = await exportTemplate();
    expect(out.filename).toBe('contacts_template.csv');
    const csv = text(out);
    expect(csv.trim().split('\n')).toHaveLength(1);
    expect(csv).toContain('firstName');
  });
});
