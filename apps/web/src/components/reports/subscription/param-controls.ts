import type { ParameterDef } from '@ga10/shared';

export type ControlKind = 'text' | 'number' | 'boolean' | 'enum' | 'date' | 'entity';

/** Choose the guided control for a param: explicit widget wins, else derive from type. */
export function resolveControlKind(param: ParameterDef): ControlKind {
  switch (param.widget) {
    case 'entity':  return 'entity';
    case 'date':    return 'date';
    case 'enum':    return 'enum';
    case 'boolean': return 'boolean';
    case 'number':  return 'number';
    case 'text':    return 'text'; // explicit text widget overrides the type-derived control
    default: break; // 'auto' or undefined
  }
  switch (param.type) {
    case 'enum':    return 'enum';
    case 'boolean': return 'boolean';
    case 'number':  return 'number';
    case 'date':    return 'date';
    default:        return 'text';
  }
}

/** Per-field validation. Returns an error code or null. */
export function validateParam(param: ParameterDef, value: string): 'required' | 'number' | 'enum' | null {
  const v = (value ?? '').trim();
  if (v === '') return param.required ? 'required' : null;
  if (param.type === 'number' && Number.isNaN(Number(v))) return 'number';
  if (param.type === 'enum' && param.options && !param.options.includes(v)) return 'enum';
  return null;
}

/** True when every declared param passes validation (required or filled-optional). */
export function allParamsValid(params: ParameterDef[], values: Record<string, string>): boolean {
  return params.every((def) => validateParam(def, values[def.name] ?? '') === null);
}
