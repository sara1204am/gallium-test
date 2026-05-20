'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { SerializedFormDefinition } from '@ga10/shared';
import {
  putFormDefinitions,
  getCachedFormDefinition,
} from '@/lib/db/offline-db';

const STALE_MS = 5 * 60_000;

interface FormDefinitionsListResponse {
  items: SerializedFormDefinition[];
}

/**
 * Fetch the canonical list of serialized form definitions from the server and
 * mirror the result into Dexie so individual forms remain available offline.
 *
 * Gated by `navigator.onLine`: when the browser is offline we do not even
 * attempt a network round-trip — the cache (populated on a previous online
 * visit) is the authoritative source.
 */
export function useFormDefinitionsList() {
  const query = useQuery({
    queryKey: ['form-definitions'],
    queryFn: async (): Promise<FormDefinitionsListResponse> => {
      const res = await fetch('/api/forms/definitions', {
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error(`Failed to fetch form definitions: ${res.status}`);
      }
      const json = (await res.json()) as FormDefinitionsListResponse;
      const now = Date.now();
      await putFormDefinitions(
        json.items.map((definition) => ({
          formId: definition.formId,
          definition,
          cachedAt: now,
        })),
      );
      return json;
    },
    staleTime: STALE_MS,
    // Reading `navigator.onLine` inline is safe here because TanStack Query
    // only evaluates `enabled` on the client. SSR will skip the query because
    // the QueryClient never executes there.
    enabled: typeof navigator === 'undefined' ? false : navigator.onLine,
  });

  return {
    data: query.data,
    isLoading: query.isLoading,
    isError: query.isError,
  };
}

interface UseFormDefinitionResult {
  definition: SerializedFormDefinition | undefined;
  isLoading: boolean;
  isOffline: boolean;
  isStale: boolean;
}

interface CachedState {
  definition: SerializedFormDefinition | undefined;
  cachedAt: number | undefined;
}

/**
 * Resolve a single form definition by id with offline-first semantics.
 *
 *  1. Triggers `useFormDefinitionsList` so the cache stays warm.
 *  2. Reads the requested form from Dexie on mount and after any list
 *     refetch — so the renderer keeps working even when the network is gone.
 *  3. Tracks browser online status with the same `online`/`offline` listener
 *     pattern as `useOfflineSync`.
 */
export function useFormDefinition(formId: string): UseFormDefinitionResult {
  const list = useFormDefinitionsList();
  const [cached, setCached] = useState<CachedState>({
    definition: undefined,
    cachedAt: undefined,
  });
  // Mirror `useOfflineSync`: start `true` so SSR and the first client render
  // agree. We read `navigator.onLine` inside the effect.
  const [online, setOnline] = useState(true);

  // Hydrate cached state from Dexie on mount, whenever the requested formId
  // changes, and whenever the list query produces fresh data.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const row = await getCachedFormDefinition(formId);
      if (cancelled) return;
      setCached({
        definition: row?.definition,
        cachedAt: row?.cachedAt,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [formId, list.data]);

  useEffect(() => {
    setOnline(navigator.onLine);
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const isOffline = !online || (list.isError && cached.definition !== undefined);
  const isStale =
    cached.cachedAt != null && Date.now() - cached.cachedAt > STALE_MS;

  return {
    definition: cached.definition,
    // Still "loading" only while we have neither a cached row nor a list
    // response — once either resolves the consumer can start rendering.
    isLoading: cached.definition === undefined && list.isLoading,
    isOffline,
    isStale,
  };
}
