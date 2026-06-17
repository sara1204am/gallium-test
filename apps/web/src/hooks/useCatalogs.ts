'use client';

import { useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { catalogKeys } from '@/lib/api/catalog-keys';
import { type CatalogItemRow, type CatalogRow, listCatalogs, listItems } from '@/lib/api/catalog';

export interface UseCatalogsResult {
  /** Catalog code → its active items. A code only appears once its items load. */
  byCode: Record<string, CatalogItemRow[]>;
  isLoading: boolean;
}

/**
 * Loads catalog items for a set of catalog CODES, caching each code as its own
 * persisted query (`catalogKeys.byCode`). Codes already in cache are reused;
 * only missing ones fetch (TanStack dedups in-flight requests, so no manual
 * loading-set is needed). Modelled on the legacy zn45 catalog.store
 * `loadCatalogs(codes)` access pattern.
 *
 * No language keying: items carry `labelTranslations`, so the same cached data
 * serves every locale — callers resolve labels at render time.
 */
export function useCatalogs(codes: readonly string[]): UseCatalogsResult {
  const codesKey = codes.join(',');

  const listQuery = useQuery<CatalogRow[]>({
    queryKey: catalogKeys.lists(),
    queryFn: listCatalogs,
  });

  const catalogs = listQuery.data;

  // Requested code → catalog id (only for codes that actually exist).
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on codesKey — the `codes` array identity is unstable across renders; recompute only when the catalog list or the requested codes change.
  const idByCode = useMemo(() => {
    const out: Record<string, string> = {};
    const wanted = new Set(codes);
    for (const c of catalogs ?? []) {
      if (wanted.has(c.code)) out[c.code] = c.id;
    }
    return out;
  }, [catalogs, codesKey]);

  const itemQueries = useQueries({
    queries: codes.map((code) => {
      const catalogId = idByCode[code];
      return {
        queryKey: catalogKeys.byCode(code),
        queryFn: () => listItems(catalogId as string, { activeOnly: true }),
        enabled: !!catalogId,
      };
    }),
  });

  // Stable signature: only recompute `byCode` when a query's data actually
  // updates (not on every render), so downstream memos stay stable.
  const sig = itemQueries.map((q) => q.dataUpdatedAt).join(',');

  // biome-ignore lint/correctness/useExhaustiveDependencies: `sig` (per-query dataUpdatedAt) + codesKey are the stable signal; depending on the freshly-allocated `itemQueries`/`codes` each render would defeat the memo.
  const byCode = useMemo(() => {
    const out: Record<string, CatalogItemRow[]> = {};
    codes.forEach((code, i) => {
      const data = itemQueries[i]?.data;
      if (data) out[code] = data;
    });
    return out;
  }, [sig, codesKey]);

  const isLoading = listQuery.isLoading || itemQueries.some((q) => q.isLoading);

  return { byCode, isLoading };
}
