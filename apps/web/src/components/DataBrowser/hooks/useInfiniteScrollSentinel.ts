'use client';

import { type RefObject, useEffect, useRef } from 'react';

export interface UseInfiniteScrollSentinelOptions {
  hasMore: boolean;
  isFetching: boolean;
  onLoadMore: () => void;
  rootMargin?: string;
}

export interface UseInfiniteScrollSentinelResult {
  sentinelRef: RefObject<HTMLDivElement | null>;
}

/**
 * Spec B IS1 — observes a sentinel element and triggers `onLoadMore` when it
 * scrolls into view, provided there is more data and no fetch is in flight.
 */
export function useInfiniteScrollSentinel({
  hasMore,
  isFetching,
  onLoadMore,
  rootMargin = '120px',
}: UseInfiniteScrollSentinelOptions): UseInfiniteScrollSentinelResult {
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Keep the latest values in a ref so the observer callback always sees fresh
  // state without re-creating the observer on every render.
  const stateRef = useRef({ hasMore, isFetching, onLoadMore });
  stateRef.current = { hasMore, isFetching, onLoadMore };

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const node = sentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry?.isIntersecting) return;
        const { hasMore: more, isFetching: fetching, onLoadMore: load } = stateRef.current;
        if (more && !fetching) load();
      },
      { rootMargin },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [rootMargin]);

  return { sentinelRef };
}
