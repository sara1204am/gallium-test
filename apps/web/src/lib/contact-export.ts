// Contact export serialiser. Converts AddressBookRow[] to the requested format.
// Formats: csv, xlsx, vcf, json, gmail-csv, outlook-csv.
//
// xlsx uses SheetJS (xlsx package). csv/gmail-csv/outlook-csv use papaparse.
// vcf delegates to vcard.ts. json uses JSON.stringify.

import * as XLSX from 'xlsx';
import Papa from 'papaparse';
import type { AddressBookRow } from '@/server/repositories/address-book.repository';
import { serialiseVCardCollection, coerceVCardEmails, coerceVCardPhones } from './vcard';

export type ExportFormat = 'csv' | 'xlsx' | 'vcf' | 'json' | 'gmail-csv' | 'outlook-csv';

export interface ExportResult {
  content: Buffer;
  mimeType: string;
  filename: string;
}

// ─── Field extractors ─────────────────────────────────────────────────────────

function fullName(r: AddressBookRow): string {
  return `${r.firstName} ${r.lastName}`.trim();
}

function primaryEmail(r: AddressBookRow): string {
  return r.email ?? '';
}

function primaryPhone(r: AddressBookRow): string {
  return r.phone ?? '';
}

function tagsString(r: AddressBookRow): string {
  const t = r.tags;
  if (!Array.isArray(t)) return '';
  return (t as string[]).join(', ');
}

// ─── Generic CSV ──────────────────────────────────────────────────────────────

const CSV_FIELDS = [
  'id', 'firstName', 'lastName', 'email', 'phone', 'organization',
  'address', 'contactTypeCt', 'jobCt', 'officeId', 'notes',
  'tags', 'consentGiven', 'consentDate', 'languagePref',
  'followUpAt', 'lastContactedAt', 'aiScore', 'status', 'createdAt',
] as const;

function toGenericRow(r: AddressBookRow): Record<string, string | number | boolean | null> {
  return {
    id: r.id,
    firstName: r.firstName,
    lastName: r.lastName,
    email: r.email,
    phone: r.phone,
    organization: r.organization,
    address: r.address,
    contactTypeCt: r.contactTypeCt,
    jobCt: r.jobCt,
    officeId: r.officeId,
    notes: r.notes,
    tags: tagsString(r),
    consentGiven: r.consentGiven,
    consentDate: r.consentDate ? r.consentDate.toISOString() : null,
    languagePref: r.languagePref,
    followUpAt: r.followUpAt ? r.followUpAt.toISOString() : null,
    lastContactedAt: r.lastContactedAt ? r.lastContactedAt.toISOString() : null,
    aiScore: r.aiScore,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
  };
}

// ─── Gmail CSV ───────────────────────────────────────────────────────────────
// Minimum column set that Gmail contacts import accepts (as of 2024).

function toGmailRow(r: AddressBookRow): Record<string, string> {
  return {
    Name: fullName(r),
    'Given Name': r.firstName,
    'Family Name': r.lastName,
    'E-mail 1 - Type': 'Work',
    'E-mail 1 - Value': primaryEmail(r),
    'Phone 1 - Type': 'Work',
    'Phone 1 - Value': primaryPhone(r),
    'Organization 1 - Name': r.organization ?? '',
    'Organization 1 - Title': r.jobCt ?? '',
    'Address 1 - Type': 'Work',
    'Address 1 - Formatted': r.address ?? '',
    Notes: r.notes ?? '',
    'Group Membership': tagsString(r),
  };
}

// ─── Outlook CSV ─────────────────────────────────────────────────────────────
// Outlook desktop default import format.

function toOutlookRow(r: AddressBookRow): Record<string, string> {
  return {
    'First Name': r.firstName,
    'Last Name': r.lastName,
    'Company': r.organization ?? '',
    'Job Title': r.jobCt ?? '',
    'E-mail Address': primaryEmail(r),
    'Business Phone': primaryPhone(r),
    'Business Street': r.address ?? '',
    'Notes': r.notes ?? '',
    'Categories': tagsString(r),
  };
}

// ─── Export dispatcher ────────────────────────────────────────────────────────

export async function exportContacts(
  rows: AddressBookRow[],
  format: ExportFormat,
  filenameBase = 'contacts',
): Promise<ExportResult> {
  switch (format) {
    case 'csv': {
      const data = rows.map(toGenericRow);
      const csv = Papa.unparse(data, { header: true, columns: CSV_FIELDS as unknown as string[] });
      return {
        content: Buffer.from(csv, 'utf-8'),
        mimeType: 'text/csv; charset=utf-8',
        filename: `${filenameBase}.csv`,
      };
    }

    case 'gmail-csv': {
      const data = rows.map(toGmailRow);
      const csv = Papa.unparse(data, { header: true });
      return {
        content: Buffer.from(csv, 'utf-8'),
        mimeType: 'text/csv; charset=utf-8',
        filename: `${filenameBase}_gmail.csv`,
      };
    }

    case 'outlook-csv': {
      const data = rows.map(toOutlookRow);
      const csv = Papa.unparse(data, { header: true });
      return {
        content: Buffer.from(csv, 'utf-8'),
        mimeType: 'text/csv; charset=utf-8',
        filename: `${filenameBase}_outlook.csv`,
      };
    }

    case 'xlsx': {
      const data = rows.map(toGenericRow);
      const ws = XLSX.utils.json_to_sheet(data, { header: CSV_FIELDS as unknown as string[] });
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Contacts');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      return {
        content: buf,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: `${filenameBase}.xlsx`,
      };
    }

    case 'vcf': {
      const inputs = rows.map((r) => ({
        id: r.id,
        firstName: r.firstName,
        lastName: r.lastName,
        organization: r.organization,
        jobTitle: r.jobCt,
        address: r.address,
        notes: r.notes,
        emails: coerceVCardEmails(r.emails, r.email),
        phones: coerceVCardPhones(r.phones, r.phone),
        gravatarHash: r.gravatarHash,
        latitude: r.latitude,
        longitude: r.longitude,
      }));
      const vcf = serialiseVCardCollection(inputs);
      return {
        content: Buffer.from(vcf, 'utf-8'),
        mimeType: 'text/vcard; charset=utf-8',
        filename: `${filenameBase}.vcf`,
      };
    }

    case 'json': {
      const data = rows.map(toGenericRow);
      const json = JSON.stringify(data, null, 2);
      return {
        content: Buffer.from(json, 'utf-8'),
        mimeType: 'application/json; charset=utf-8',
        filename: `${filenameBase}.json`,
      };
    }
  }
}

// ─── Template ─────────────────────────────────────────────────────────────────

/** Returns a blank template (headers only) for the requested format. */
export async function exportTemplate(format: 'csv' | 'xlsx' = 'csv'): Promise<ExportResult> {
  if (format === 'xlsx') {
    const ws = XLSX.utils.aoa_to_sheet([CSV_FIELDS as unknown as string[]]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Contacts');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    return {
      content: buf,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: 'contacts_template.xlsx',
    };
  }
  const csv = CSV_FIELDS.join(',') + '\n';
  return {
    content: Buffer.from(csv, 'utf-8'),
    mimeType: 'text/csv; charset=utf-8',
    filename: 'contacts_template.csv',
  };
}
