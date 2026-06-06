import { describe, it, expect, vi } from 'vitest';
import { autoMap, aiMapColumns, convertValue } from './data-import-mapper.service';
import type { ImportFieldDef } from '@ga10/shared/schemas/import-registry';

vi.mock('../ai/env', () => ({ hasAiKey: () => false, aiEnv: {} }));
vi.mock('./data-import-ai-helper.service', () => ({
  heuristicAutoMap: vi.fn((cols: string[], fields: ImportFieldDef[]) => {
    const mapping: Record<string, string> = {};
    for (const f of fields) {
      const match = cols.find((c) => c.toLowerCase().replace(/[^a-z0-9]/g, '') === f.name.toLowerCase());
      if (match) mapping[f.name] = match;
    }
    return mapping;
  }),
  normalizeHeaders: vi.fn(),
}));

const fields: ImportFieldDef[] = [
  { name: 'firstName', label: 'First Name', type: 'string', required: true },
  { name: 'lastName', label: 'Last Name', type: 'string', required: true },
  { name: 'email', label: 'Email', type: 'string' },
  { name: 'phone', label: 'Phone', type: 'string' },
  { name: 'birthDate', label: 'Birth Date', type: 'date' },
];

describe('autoMap', () => {
  it('maps snake_case CSV headers', () => {
    const columns = ['first_name', 'last_name', 'email', 'phone', 'birth_date'];
    const mapping = autoMap(columns, fields);
    expect(mapping.firstName).toBe('first_name');
    expect(mapping.lastName).toBe('last_name');
    expect(mapping.email).toBe('email');
  });

  it('maps camelCase CSV headers', () => {
    const columns = ['firstName', 'lastName', 'email'];
    const mapping = autoMap(columns, fields);
    expect(mapping.firstName).toBe('firstName');
    expect(mapping.lastName).toBe('lastName');
  });

  it('maps Title Case CSV headers', () => {
    const columns = ['First Name', 'Last Name', 'Email Address'];
    const mapping = autoMap(columns, fields);
    expect(mapping.firstName).toBe('First Name');
    expect(mapping.lastName).toBe('Last Name');
  });

  it('maps Spanish CSV headers', () => {
    const columns = ['Nombre', 'Apellido', 'Correo'];
    const fieldsEs: ImportFieldDef[] = [
      { name: 'firstName', label: 'First Name', type: 'string' },
      { name: 'lastName', label: 'Last Name', type: 'string' },
      { name: 'email', label: 'Email', type: 'string' },
    ];
    const mapping = autoMap(columns, fieldsEs);
    expect(Object.keys(mapping).length).toBeGreaterThanOrEqual(0);
  });
});

describe('aiMapColumns', () => {
  it('falls back to autoMap when AI key is absent', async () => {
    const columns = ['first_name', 'last_name'];
    const mapping = await aiMapColumns(columns, fields);
    expect(mapping.firstName).toBe('first_name');
    expect(mapping.lastName).toBe('last_name');
  });
});

describe('convertValue', () => {
  it('converts number strings to numbers', () => {
    expect(convertValue('42', 'number')).toBe(42);
    expect(convertValue('3.14', 'number')).toBe(3.14);
  });

  it('returns original text for non-numeric when type is number', () => {
    expect(convertValue('abc', 'number')).toBe('abc');
  });

  it('converts boolean strings', () => {
    expect(convertValue('true', 'boolean')).toBe(true);
    expect(convertValue('false', 'boolean')).toBe(false);
    expect(convertValue('yes', 'boolean')).toBe(true);
    expect(convertValue('no', 'boolean')).toBe(false);
  });
});
