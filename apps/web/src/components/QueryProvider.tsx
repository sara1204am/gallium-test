'use client';

import { QueryCache, QueryClient, MutationCache } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { get, set, del, createStore, type UseStore } from 'idb-keyval';
import { useState } from 'react';
import { ApiError } from '@/lib/api/client';
import { CATALOG_QUERY_PREFIXES, isCatalogQueryKey } from '@/lib/api/catalog-keys';
import { isPublicPage } from '@/lib/auth/public-pages';

// How long a persisted catalog blob stays valid while the client is closed/
// offline. Freshness while open is delivered by the `catalog:changed` WS event
// (see CatalogCacheSync); this is just the staleness ceiling for a long absence.
const CATALOG_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days
// Bump CATALOG_BUSTER whenever the CatalogRow / CatalogItemRow DTO shape
// changes so old persisted blobs are discarded instead of mis-hydrated.
const CATALOG_BUSTER = 'catalog-v1';

// Redirect to login preserving the current path as ?next= so the login form
// can send the user back after a successful sign-in.
function redirectToLogin(loginPath: '/login' | '/portal/login' = '/login'): void {
  if (typeof window === 'undefined') return;
  const next = encodeURIComponent(window.location.pathname + window.location.search);
  window.location.replace(`${loginPath}?next=${next}`);
}

// Called for every query / mutation error. We intercept 401 (session expired
// mid-flight) and perform a hard redirect so the middleware's ?next= mechanism
// kicks in and the user is returned to the right page after re-login.
// 403 errors (permission denied) are left to the individual page/component to
// surface — the user IS authenticated, they just lack the required role.
function onGlobalError(error: unknown): void {
  if (error instanceof ApiError && error.status === 401) {
    // A background probe (e.g. AI capabilities) 401s by design on public auth
    // pages while logged out — never bounce the visitor away from them.
    if (typeof window !== 'undefined' && isPublicPage(window.location.pathname)) return;
    // Detect portal surface by URL prefix so we redirect to the right login.
    const isPortal = typeof window !== 'undefined' && window.location.pathname.startsWith('/portal');
    redirectToLogin(isPortal ? '/portal/login' : '/login');
  }
}

// Single TanStack Query client for the app. Created inside useState so it is
// instantiated once per browser session (not recreated on re-render, and never
// shared across requests on the server).
function makeQueryClient(catalogMaxAge: number): QueryClient {
  const client = new QueryClient({
    queryCache: new QueryCache({ onError: onGlobalError }),
    mutationCache: new MutationCache({ onError: onGlobalError }),
    defaultOptions: {
      queries: {
        // Data is considered fresh for 30s — navigating back to a page within
        // that window serves from cache instead of refetching.
        staleTime: 30_000,
        // Keep unused query data for 5 min before garbage collection.
        gcTime: 5 * 60_000,
        // Never retry auth errors — a second attempt will fail the same way
        // and delay the redirect needlessly.
        retry: (failureCount, error) => {
          if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return false;
          return failureCount < 2;
        },
        retryDelay: (attempt) => Math.min(1_000 * 2 ** attempt, 30_000),
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: 0,
      },
    },
  });

  // Catalog (reference-data) queries: keep them effectively non-stale and alive
  // for the full persistence window. The `catalog:changed` WS event invalidates
  // them when they actually change, so polling/auto-refetch is unnecessary and
  // would defeat the persistent cache.
  for (const prefix of CATALOG_QUERY_PREFIXES) {
    client.setQueryDefaults([...prefix], { staleTime: Infinity, gcTime: catalogMaxAge });
  }

  return client;
}

// IndexedDB-backed storage for the query persister. Uses a DEDICATED store so it
// never collides with the existing `ga10-offline` Dexie DB. SSR-safe: this file
// is `'use client'` but still renders on the server during SSR, where
// `indexedDB` is undefined — the store is created lazily and all ops no-op when
// it is unavailable, so import-time and SSR never touch IndexedDB.
let idbStoreRef: UseStore | undefined;
function idbStore(): UseStore | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!idbStoreRef) idbStoreRef = createStore('ga10-query-cache', 'rq');
  return idbStoreRef;
}

const idbStorage = {
  getItem: async (key: string): Promise<string | null> => {
    const store = idbStore();
    if (!store) return null;
    return (await get<string>(key, store)) ?? null;
  },
  setItem: async (key: string, value: string): Promise<void> => {
    const store = idbStore();
    if (!store) return;
    await set(key, value, store);
  },
  removeItem: async (key: string): Promise<void> => {
    const store = idbStore();
    if (!store) return;
    await del(key, store);
  },
};

const persister = createAsyncStoragePersister({
  storage: idbStorage,
  key: 'ga10-rq-catalog',
  throttleTime: 1_000,
});

export function QueryProvider({
  children,
  // Browser catalog-cache lifetime; the root injects `cache_catalog_client_max_age_ms`,
  // defaulting to CATALOG_MAX_AGE (7d) when unset.
  catalogMaxAgeMs = CATALOG_MAX_AGE,
}: {
  children: React.ReactNode;
  catalogMaxAgeMs?: number;
}) {
  const [client] = useState(() => makeQueryClient(catalogMaxAgeMs));
  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={{
        persister,
        maxAge: catalogMaxAgeMs,
        buster: CATALOG_BUSTER,
        // Persist ONLY successful catalog queries — never errors/pending, and
        // never non-catalog data (beneficiary PII etc. must not reach IndexedDB).
        dehydrateOptions: {
          shouldDehydrateQuery: (query) =>
            query.state.status === 'success' && isCatalogQueryKey(query.queryKey),
        },
      }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
