// Translate FilterBuilder groups into a Prisma `where` fragment.
//
// Security: only fields declared in `fieldConfig` are honored — unknown fields
// are dropped, so the client cannot filter by arbitrary columns. Each condition
// is coerced by its declared type before being mapped to a Prisma operator.

import type { FilterConditionDto, FilterFieldConfig, FilterFieldDef, FilterGroupDto, FilterOp } from './types';

type Clause = Record<string, unknown>;

/** Coerce the raw string value to the field's logical type. `undefined` = skip. */
function coerce(value: string, type: FilterFieldDef['type']): string | number | boolean | Date | undefined {
  if (value === '' || value == null) return undefined;
  switch (type) {
    case 'number': {
      const n = Number(value);
      return Number.isFinite(n) ? n : undefined;
    }
    case 'date': {
      const d = new Date(value);
      return Number.isNaN(d.getTime()) ? undefined : d;
    }
    case 'boolean':
      return value === 'true' || value === '1';
    default:
      return value;
  }
}

/** Map a single (op, value) pair to a Prisma scalar-filter object. */
function scalarClause(op: FilterOp, value: string | number | boolean | Date, type: FilterFieldDef['type']): Clause | null {
  const insensitive = type === 'text' ? { mode: 'insensitive' as const } : {};
  switch (op) {
    case 'eq':
      return type === 'text' ? { equals: value, ...insensitive } : { equals: value };
    case 'neq':
      return type === 'text' ? { not: { equals: value, ...insensitive } } : { not: value };
    case 'contains':
      return { contains: String(value), ...insensitive };
    case 'not_contains':
      return { not: { contains: String(value), ...insensitive } };
    case 'gt':
      return { gt: value };
    case 'gte':
      return { gte: value };
    case 'lt':
      return { lt: value };
    case 'lte':
      return { lte: value };
    default:
      return null;
  }
}

function conditionClause(cond: FilterConditionDto, def: FilterFieldDef): Clause | null {
  const value = coerce(cond.value, def.type);
  if (value === undefined) return null;

  // Array (Postgres text[]) columns: equality/contains map to `has`.
  if (def.type === 'array') {
    if (cond.op === 'eq' || cond.op === 'contains') return { [cond.field]: { has: String(value) } };
    if (cond.op === 'neq' || cond.op === 'not_contains') return { NOT: { [cond.field]: { has: String(value) } } };
    return null;
  }

  const filter = scalarClause(cond.op, value, def.type);
  if (!filter) return null;

  if (def.relation) {
    return { [def.relation.path]: { [def.relation.field]: filter } };
  }
  return { [cond.field]: filter };
}

/**
 * Translate filter groups into a Prisma `where` fragment to AND with the base
 * where. Returns `undefined` when nothing valid remains. Groups are ANDed
 * together; conditions within a group use the group's AND/OR operator.
 */
export function translateFilterGroups(
  groups: FilterGroupDto[] | undefined,
  fieldConfig: FilterFieldConfig,
): Clause | undefined {
  if (!groups || groups.length === 0) return undefined;

  const groupClauses: Clause[] = [];
  for (const group of groups) {
    const condClauses: Clause[] = [];
    for (const cond of group.conditions) {
      const def = fieldConfig[cond.field];
      if (!def) continue; // unknown field — dropped (allowlist)
      const clause = conditionClause(cond, def);
      if (clause) condClauses.push(clause);
    }
    if (condClauses.length === 0) continue;
    if (condClauses.length === 1) groupClauses.push(condClauses[0] as Clause);
    else groupClauses.push({ [group.operator]: condClauses });
  }

  if (groupClauses.length === 0) return undefined;
  return groupClauses.length === 1 ? groupClauses[0] : { AND: groupClauses };
}
