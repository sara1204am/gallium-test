// Shared identity for every catalog (reference-data) TanStack Query key.
//
// Catalogs are read-heavy, rarely-mutated lookup data. They are cached on the
// client (persisted to IndexedDB — see QueryProvider) and invalidated almost
// instantly by the `catalog:changed` WebSocket event (see CatalogCacheSync).
// Both the persister's `shouldDehydrateQuery` and the WS invalidation listener
// must agree on WHICH queries are "catalog" queries — this file is the single
// source of truth for that decision.
//
// IMPORTANT: any NEW catalog query MUST either use `catalogKeys` below or add
// its prefix to `CATALOG_QUERY_PREFIXES`, otherwise it will neither persist nor
// invalidate on change.

/**
 * Granular key factory for catalog data. New consumers should prefer these so
 * persistence/invalidation/dedup are per-code rather than one monolithic blob.
 * Modelled on the legacy zn45 `catalog.store.ts` `getCatalog(code)` access.
 */
export const catalogKeys = {
  /** Root — matches all factory-keyed catalog queries. */
  all: ['catalog'] as const,
  /** The list of catalog definitions. */
  lists: () => ['catalog', 'list'] as const,
  /** Items of a single catalog, addressed by its CODE (cache unit). */
  byCode: (code: string) => ['catalog', 'byCode', code] as const,
  /** Items of a single catalog, addressed by its id. */
  items: (catalogId: string) => ['catalog', 'items', catalogId] as const,
} as const;

/**
 * Every query-key prefix that identifies catalog/reference data. Includes the
 * new `catalogKeys` root plus the pre-existing keys used across the app
 * (CatalogWorkbench, beneficiary form, form-engine, catalog picker) so the
 * persistence + invalidation layers cover them without a big-bang rename.
 */
export const CATALOG_QUERY_PREFIXES: readonly (readonly unknown[])[] = [
  ['catalog'], // catalogKeys factory root (useCatalogs byCode, lists, items)
  ['catalogs'], // CatalogWorkbench list + ['catalogs','system',...] picker
  ['catalog-items'], // CatalogWorkbench items
  ['beneficiary-catalogs'], // legacy beneficiary batch (fallback)
  ['form-engine', 'catalogs'], // form-engine project catalogs
  ['form-engine', 'catalog'], // form-engine single catalog
];

function matchesPrefix(key: readonly unknown[], prefix: readonly unknown[]): boolean {
  if (key.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (key[i] !== prefix[i]) return false;
  }
  return true;
}

/**
 * True when a TanStack Query key addresses catalog/reference data. Used by the
 * IndexedDB persister (`shouldDehydrateQuery`) and the `catalog:changed` WS
 * listener (`invalidateQueries({ predicate })`). Defensive against non-array or
 * empty keys.
 */
export function isCatalogQueryKey(queryKey: unknown): boolean {
  if (!Array.isArray(queryKey) || queryKey.length === 0) return false;
  return CATALOG_QUERY_PREFIXES.some((prefix) => matchesPrefix(queryKey, prefix));
}
