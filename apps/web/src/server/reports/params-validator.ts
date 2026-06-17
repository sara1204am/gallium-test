import { z } from 'zod';
import type { ParameterDef } from '@ga10/shared';

// Runtime param values arrive as strings (the UI controls store strings). The
// validator accepts those string forms (coercing numbers/dates) so validation
// passes; `coerceParams` then produces the real typed values used to interpolate
// the datasource `where` (a numeric/date field needs a number/Date, not a string).
export function buildParamsValidator(paramDefs: ParameterDef[]): z.ZodSchema {
  const shape: Record<string, z.ZodType> = {};
  for (const param of paramDefs) {
    let schema: z.ZodType;
    switch (param.type) {
      case 'string':  schema = z.string().max(500); break;
      case 'number':  schema = z.coerce.number().finite(); break;
      case 'date':    schema = z.coerce.date(); break;
      // The boolean control sends the strings 'true'/'false'; accept those + real booleans
      // (z.coerce.boolean would turn the string 'false' into true).
      case 'boolean': schema = z.union([z.boolean(), z.enum(['true', 'false'])]); break;
      case 'enum':    schema = z.enum(param.options as [string, ...string[]]); break;
      default:        schema = z.unknown();
    }
    shape[param.name] = param.required ? schema : schema.optional();
  }
  return z.object(shape).strict();
}

function coerceOne(def: ParameterDef, raw: unknown): unknown {
  switch (def.type) {
    case 'number': {
      const n = Number(raw);
      return Number.isFinite(n) ? n : raw;
    }
    case 'boolean':
      return raw === true || raw === 'true';
    case 'date': {
      const d = new Date(String(raw));
      return Number.isNaN(d.getTime()) ? raw : d;
    }
    default:
      return raw; // string, enum — left as-is
  }
}

// Returns a copy of `values` with each declared param coerced to its real type
// (number/Date/boolean) so `{{token}}` interpolation yields a value Prisma accepts.
// Empty/absent values and keys not in `defs` are left untouched.
export function coerceParams(
  defs: ParameterDef[],
  values: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...values };
  for (const def of defs) {
    const raw = values[def.name];
    if (raw === undefined || raw === null || raw === '') continue;
    out[def.name] = coerceOne(def, raw);
  }
  return out;
}
