// Search provider registry + request helpers (Phase 3).

import { SEARCH_PROVIDERS } from './providers';
import type { SearchEntityType, SearchProvider } from './types';

const VALID_TYPES = new Set<SearchEntityType>([
  'beneficiaries',
  'documents',
  'forms',
  'reports',
  'offices',
  'users',
]);

/** Parse the `?types=` CSV into known entity types, or null when absent/empty. */
export function parseTypesParam(raw: string | null): SearchEntityType[] | null {
  if (!raw) return null;
  const types = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is SearchEntityType => VALID_TYPES.has(s as SearchEntityType));
  return types.length ? types : null;
}

/** Providers to run for the requested types (all when null). */
export function selectProviders(types: SearchEntityType[] | null): SearchProvider[] {
  if (!types) return SEARCH_PROVIDERS;
  return SEARCH_PROVIDERS.filter((p) => types.includes(p.type));
}

export { SEARCH_PROVIDERS };
