// Generic keyset (cursor) pagination for list endpoints.
//
// Centralizes the cursor encode/decode, the `orderBy` + keyset `where`
// construction, and the take-limit+1 → pop → nextCursor dance that every
// `list<Entity>` repository previously hand-rolled. Each repository keeps its
// own typed `findMany`/`count` closures (so `select` typing is preserved) and
// declares a `SortFieldConfig`; this module does the rest.

import type { ListResult, SortDir, SortFieldConfig } from './types';

interface CursorPayload {
  sortValue: string;
  id: string;
}

export function encodeCursor(sortValue: string, id: string): string {
  return Buffer.from(JSON.stringify({ sortValue, id })).toString('base64');
}

export function decodeCursor(cursor: string): CursorPayload | null {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64').toString('utf-8')) as CursorPayload;
    if (typeof parsed?.sortValue !== 'string' || typeof parsed?.id !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Read a row's sort value (scalar or one-hop relation) as a cursor string. */
function readSortValue(row: Record<string, unknown>, sortField: string, config: SortFieldConfig): string {
  const def = config[sortField];
  let raw: unknown;
  if (def?.relation) {
    const rel = row[def.relation.path] as Record<string, unknown> | null | undefined;
    raw = rel?.[def.relation.field];
  } else {
    raw = row[sortField];
  }
  return raw instanceof Date ? raw.toISOString() : String(raw ?? '');
}

/** Build the Prisma `orderBy` array (sort field first, then `id` tie-break). */
function buildOrderBy(sortField: string, dir: SortDir, config: SortFieldConfig): Record<string, unknown>[] {
  const def = config[sortField];
  const primary: Record<string, unknown> = def?.relation
    ? { [def.relation.path]: { [def.relation.field]: dir } }
    : { [sortField]: dir };
  return [primary, { id: 'asc' }];
}

/** Build the keyset `where` fragment that advances past the decoded cursor. */
function buildKeysetWhere(
  sortField: string,
  dir: SortDir,
  decoded: CursorPayload,
  config: SortFieldConfig,
): Record<string, unknown> {
  const def = config[sortField];
  const ltgt = dir === 'desc' ? 'lt' : 'gt';
  const value: unknown = def?.isDate ? new Date(decoded.sortValue) : decoded.sortValue;

  const fieldLt = def?.relation
    ? { [def.relation.path]: { [def.relation.field]: { [ltgt]: value } } }
    : { [sortField]: { [ltgt]: value } };
  const fieldEq = def?.relation
    ? { [def.relation.path]: { [def.relation.field]: value }, id: { gt: decoded.id } }
    : { [sortField]: value, id: { gt: decoded.id } };

  return { OR: [fieldLt, fieldEq] };
}

/** Compose a base `where` with an optional extra fragment (filter groups). */
export function combineWhere(
  base: Record<string, unknown>,
  extra?: Record<string, unknown>,
): Record<string, unknown> {
  if (!extra || Object.keys(extra).length === 0) return base;
  return { AND: [base, extra] };
}

export interface KeysetListOptions<T extends { id: string }> {
  findMany: (args: {
    where: Record<string, unknown>;
    orderBy: Record<string, unknown>[];
    take: number;
  }) => Promise<T[]>;
  count: (where: Record<string, unknown>) => Promise<number>;
  /** Where clause WITHOUT the cursor predicate (also used for the total count). */
  baseWhere: Record<string, unknown>;
  sort?: { field: string; dir: SortDir };
  sortConfig: SortFieldConfig;
  defaultSortField: string;
  cursor?: string;
  limit: number;
}

/**
 * Run a keyset-paginated list. Validates the sort field against `sortConfig`
 * (falls back to `defaultSortField`), applies the cursor predicate, fetches
 * `limit + 1` to detect more, and returns `{ rows, nextCursor, total }`.
 */
export async function listKeyset<T extends { id: string }>(
  opts: KeysetListOptions<T>,
): Promise<ListResult<T>> {
  const limit = Math.min(Math.max(opts.limit, 1), 100);
  const requested = opts.sort?.field;
  const sortField = requested && opts.sortConfig[requested] ? requested : opts.defaultSortField;
  const sortDir: SortDir = opts.sort?.dir ?? 'desc';

  let where = opts.baseWhere;
  if (opts.cursor) {
    const decoded = decodeCursor(opts.cursor);
    if (decoded) {
      where = combineWhere(opts.baseWhere, buildKeysetWhere(sortField, sortDir, decoded, opts.sortConfig));
    }
  }

  const [rows, total] = await Promise.all([
    opts.findMany({ where, orderBy: buildOrderBy(sortField, sortDir, opts.sortConfig), take: limit + 1 }),
    opts.count(opts.baseWhere),
  ]);

  const hasMore = rows.length > limit;
  if (hasMore) rows.pop();
  const lastRow = rows[rows.length - 1];
  const nextCursor =
    hasMore && lastRow
      ? encodeCursor(readSortValue(lastRow as Record<string, unknown>, sortField, opts.sortConfig), lastRow.id)
      : undefined;

  return { rows, nextCursor, total };
}
