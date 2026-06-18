// Search provider contract (Phase 3).
//
// Each searchable entity is declared once as a provider; the GET handler simply
// iterates the registry, filters by ACL and aggregates. Adding an entity = a new
// provider (see Phase 6 reports), with no change to cache/ranking/handler.

import type { PrismaClient } from '@prisma/client';

export type SearchEntityType =
  | 'beneficiaries'
  | 'documents'
  | 'forms'
  | 'reports'
  | 'offices'
  | 'users';

export interface SearchResultItem {
  id: string;
  label: string;
  sublabel?: string;
  href: string;
}

export interface ProviderQueryArgs {
  prisma: PrismaClient;
  term: string;
  limit: number;
  /**
   * Resolved office allowlist. `undefined` = no office filter (admin/cross-office).
   * `[]` = nothing in scope (fails closed). Ignored by non-scoped providers.
   */
  scope: string[] | undefined;
  /** Current user id, for owner-scoped entities (e.g. report templates). */
  userId: string;
}

export interface SearchProvider {
  type: SearchEntityType;
  /** ACL resource checked with the `read` action to gate this provider. */
  permission: string;
  /** Office-scope resource for `resolveOfficeScope`, or null when not scoped. */
  scopeResource: string | null;
  search(args: ProviderQueryArgs): Promise<SearchResultItem[]>;
}

/**
 * Prefix-first matching with a substring fallback. The primary query uses
 * `startsWith` (btree-friendly typeahead); only when it returns fewer than
 * `limit` rows do we run a secondary `contains` pass to widen discovery, merging
 * de-duplicated results. Keeps the hot path cheap while still finding mid-word
 * matches when the prefix pass is thin.
 */
export async function prefixThenContains<T>(opts: {
  limit: number;
  run: (mode: 'prefix' | 'substring') => Promise<T[]>;
  keyOf: (row: T) => string;
}): Promise<T[]> {
  const prefix = await opts.run('prefix');
  if (prefix.length >= opts.limit) return prefix;

  const seen = new Set(prefix.map(opts.keyOf));
  const more = await opts.run('substring');
  const merged = [...prefix];
  for (const row of more) {
    if (merged.length >= opts.limit) break;
    const key = opts.keyOf(row);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(row);
    }
  }
  return merged;
}

/** String filter for a given matching mode (case-insensitive). */
export function matchFilter(mode: 'prefix' | 'substring', term: string) {
  return mode === 'prefix'
    ? { startsWith: term, mode: 'insensitive' as const }
    : { contains: term, mode: 'insensitive' as const };
}

/**
 * Split a query into whitespace-separated tokens. Multi-token queries like
 * "Miguel Sanchez" must match across columns (firstName + lastName), so callers
 * AND the per-token matches (each token matching ANY field) rather than testing
 * each field against the whole string (which never matches a name that spans two
 * columns).
 */
export function tokenize(term: string): string[] {
  return term.trim().split(/\s+/).filter(Boolean);
}
