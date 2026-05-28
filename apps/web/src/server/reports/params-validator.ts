import { z } from 'zod';
import type { ParameterDef } from '@ga10/shared';

export function buildParamsValidator(paramDefs: ParameterDef[]): z.ZodSchema {
  const shape: Record<string, z.ZodType> = {};
  for (const param of paramDefs) {
    let schema: z.ZodType;
    switch (param.type) {
      case 'string':  schema = z.string().max(500); break;
      case 'number':  schema = z.number().finite(); break;
      case 'date':    schema = z.coerce.date(); break;
      case 'boolean': schema = z.boolean(); break;
      case 'enum':    schema = z.enum(param.options as [string, ...string[]]); break;
      default:        schema = z.unknown();
    }
    shape[param.name] = param.required ? schema : schema.optional();
  }
  return z.object(shape).strict();
}
