import { describe, it, expect } from 'vitest';
import { validateRow } from './data-import-validator.service';
import type { ImportFieldDef } from '@ga10/shared/schemas/import-registry';

const addressBookFields: ImportFieldDef[] = [
  { name: 'firstName', label: 'First Name', type: 'string', required: true },
  { name: 'lastName', label: 'Last Name', type: 'string', required: true },
  { name: 'email', label: 'Email', type: 'string', required: true },
  { name: 'phone', label: 'Phone', type: 'string' },
];

const ctx = { resolveExisting: async () => null, resolveCatalogCode: async () => true };

describe('validateRow', () => {
  it('returns no errors for a valid row', () => {
    const row = { first_name: 'Alice', last_name: 'Smith', email: 'alice@test.com', phone: '+1234567890' };
    const mapping = { firstName: 'first_name', lastName: 'last_name', email: 'email', phone: 'phone' };
    const errors = validateRow(row, mapping, addressBookFields, ctx, new Map());
    expect(errors).toHaveLength(0);
  });

  it('returns error when required field is missing', () => {
    const row = { email: 'alice@test.com' };
    const mapping = { firstName: 'first_name', lastName: 'last_name', email: 'email' };
    const errors = validateRow(row, mapping, addressBookFields, ctx, new Map());
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => e.code === 'required_missing')).toBe(true);
  });

  it('detects invalid email format', () => {
    const row = { first_name: 'Alice', last_name: 'Smith', email: 'not-an-email' };
    const mapping = { firstName: 'first_name', lastName: 'last_name', email: 'email' };
    const errors = validateRow(row, mapping, addressBookFields, ctx, new Map());
    expect(errors.some((e) => e.code === 'invalid_email_format')).toBe(true);
  });

  it('detects duplicate values in file for unique fields', () => {
    const row1 = { first_name: 'Alice', email: 'alice@test.com' };
    const mapping = { firstName: 'first_name', email: 'email' };
    const seen = new Map<string, Set<unknown>>();
    const fields: ImportFieldDef[] = [
      { name: 'email', label: 'Email', type: 'string', unique: true },
    ];

    const errors1 = validateRow(row1, mapping, fields, ctx, seen);
    expect(errors1).toHaveLength(0);

    const errors2 = validateRow(row1, mapping, fields, ctx, seen);
    expect(errors2.some((e) => e.code === 'duplicate_in_file')).toBe(true);
  });

  it('accepts valid email format', () => {
    const row = { first_name: 'Alice', last_name: 'Smith', email: 'alice@sub.test.com' };
    const mapping = { firstName: 'first_name', lastName: 'last_name', email: 'email' };
    const errors = validateRow(row, mapping, addressBookFields, ctx, new Map());
    expect(errors.some((e) => e.code === 'invalid_email_format')).toBe(false);
  });
});
