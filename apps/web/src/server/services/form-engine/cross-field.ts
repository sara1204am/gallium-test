// REQ-15: cross-field validation engine (minimal).
//
// A full formula.js integration lands as a follow-up; until then we ship a
// safe comparator subset that covers the bulk of real-world rules:
//
//   { kind: 'gte',         fields: ['endDate', 'startDate'], message: '...' }
//   { kind: 'sum-equals',  fields: ['itemA','itemB'], target: 'total', message: '...' }
//   { kind: 'required-if', field: 'spouseName', when: { field: 'married', equals: true }, message: '...' }
//
// Each rule returns `{ ok: false, fieldKey, message }` on failure; the submit
// service maps the array of failures into a Zod-style ValidationError.

export type CrossFieldRule =
  | { kind: 'gte'; fields: [string, string]; message: string }
  | { kind: 'sum-equals'; fields: string[]; target: string; message: string }
  | {
      kind: 'required-if';
      field: string;
      when: { field: string; equals: unknown };
      message: string;
    };

export interface CrossFieldFailure {
  fieldKey: string;
  message: string;
}

function asNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function asTime(v: unknown): number | null {
  if (!v) return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

function isEmpty(v: unknown): boolean {
  return v == null || v === '' || (Array.isArray(v) && v.length === 0);
}

export function evaluateCrossField(
  rules: CrossFieldRule[],
  values: Record<string, unknown>,
): CrossFieldFailure[] {
  const failures: CrossFieldFailure[] = [];
  for (const rule of rules) {
    switch (rule.kind) {
      case 'gte': {
        const [a, b] = rule.fields;
        const va = values[a];
        const vb = values[b];
        const na = asNumber(va) ?? asTime(va);
        const nb = asNumber(vb) ?? asTime(vb);
        if (na != null && nb != null && na < nb) {
          failures.push({ fieldKey: a, message: rule.message });
        }
        break;
      }
      case 'sum-equals': {
        const sum = rule.fields.reduce((acc, k) => acc + (asNumber(values[k]) ?? 0), 0);
        const target = asNumber(values[rule.target]);
        if (target != null && sum !== target) {
          failures.push({ fieldKey: rule.target, message: rule.message });
        }
        break;
      }
      case 'required-if': {
        const watch = values[rule.when.field];
        if (watch === rule.when.equals && isEmpty(values[rule.field])) {
          failures.push({ fieldKey: rule.field, message: rule.message });
        }
        break;
      }
    }
  }
  return failures;
}
