import { z } from 'zod';
import type { ImportFieldDef } from '@ga10/shared/schemas/import-registry';
import type { DataImportRowError } from '@ga10/shared/schemas/import-registry';
import { convertValue } from './data-import-mapper.service';

export type ValidatorContext = {
  resolveExisting: (
    entityType: string,
    field: string,
    value: string,
  ) => Promise<{ id: string } | null>;
  resolveCatalogCode?: (catalogName: string, code: string) => Promise<boolean>;
};

export type ValidatorRule = (
  raw: Record<string, string>,
  value: unknown,
  field: ImportFieldDef,
) => string | null;

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phoneRe = /^\+?[0-9 \-()]{6,30}$/;

const builtInRules: Record<string, ValidatorRule> = {
  email: (_raw, value) =>
    typeof value === 'string' && value && !emailRe.test(value) ? 'invalid_email_format' : null,
  phone: (_raw, value) =>
    typeof value === 'string' && value && !phoneRe.test(value) ? 'invalid_phone_format' : null,
};

export function validateRow(
  row: Record<string, string>,
  mapping: Record<string, string>,
  fields: ImportFieldDef[],
  _ctx: ValidatorContext,
  fileSeenValues: Map<string, Set<unknown>>,
): DataImportRowError[] {
  const errors: DataImportRowError[] = [];
  const coerced: Record<string, unknown> = {};

  for (const field of fields) {
    const sourceCol = mapping[field.name];
    const raw = sourceCol ? row[sourceCol] : undefined;
    const trimmed = raw?.trim() ?? '';

    if (!trimmed) {
      if (field.required) {
        errors.push({
          field: field.name,
          code: 'required_missing',
          message: `${field.label} is required`,
        });
      }
      continue;
    }

    const value = convertValue(trimmed, field.type);

    if (field.unique) {
      const seen = fileSeenValues.get(field.name) ?? new Set<unknown>();
      if (seen.has(value)) {
        errors.push({
          field: field.name,
          code: 'duplicate_in_file',
          message: `${field.label} appears more than once in the file`,
        });
      } else {
        seen.add(value);
        fileSeenValues.set(field.name, seen);
      }
    }

    const rule = builtInRules[field.name];
    if (rule) {
      const err = rule(row, value, field);
      if (err) {
        errors.push({ field: field.name, code: err, message: `${field.label} ${err}` });
      }
    }

    coerced[field.name] = value;
  }

  return errors;
}

export const zBusinessRules = {
  beneficiary: z.object({
    firstName: z.string().min(1).max(50),
    lastName: z.string().min(1).max(50),
    email: z.string().email().max(100),
  }),
  address_book: z.object({
    firstName: z.string().min(1).max(50),
    lastName: z.string().min(1).max(50),
    email: z.string().email().max(100).optional(),
  }),
};
