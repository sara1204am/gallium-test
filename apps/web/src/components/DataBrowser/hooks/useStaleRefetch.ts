'use client';

import { useIsFetching } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

/**
 * Spec B FN3 — reports whether a background refetch for `queryKey` has been in
 * flight longer than `thresholdMs`. Lets the UI show a subtle "refreshing"
 * affordance only when a fetch is slow, never for fast ones.
 */
export function useStaleRefetch(queryKey: unknown[], thresholdMs = 500): boolean {
  const fetchingCount = useIsFetching({ queryKey });
  const isFetching = fetchingCount > 0;
  const [isStale, setIsStale] = useState(false);

  useEffect(() => {
    if (!isFetching) {
      setIsStale(false);
      return;
    }
    const timer = setTimeout(() => setIsStale(true), thresholdMs);
    return () => clearTimeout(timer);
  }, [isFetching, thresholdMs]);

  return isStale;
}
