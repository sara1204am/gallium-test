'use client';

// Fetches the resolved data for a single placed widget via the widget-data
// endpoint, keyed by `(type, config)` so identical widgets share a cache entry.
//
// Two short-circuits before any network call:
//  • `dataState` override — Edit-mode dev preview forces a 'loading' | 'empty' |
//    'error' | 'data' state without refetching (renderers can preview every
//    visual state). For 'data' the real query still runs.
//  • `type === 'custom'` — AI custom widgets carry their own normalized spec in
//    `config.spec`; there is nothing to fetch, so we return that spec as `data`.

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import {
  fetchWidgetData,
  type WidgetData,
} from '@/lib/api/dashboard';
import type { WidgetInstance } from '@ga10/shared';

/** Forced preview state used by Edit-mode dev tooling. */
export type WidgetDataState = 'data' | 'loading' | 'empty' | 'error';

export interface UseWidgetDataReturn {
  /** The resolved widget payload (or the custom spec / empty stub), if any. */
  data: WidgetData | undefined;
  isLoading: boolean;
  isError: boolean;
  /** Re-run the underlying query. No-op when short-circuited. */
  refetch: () => void;
}

/** Query key: `(type, config)` — identical widgets dedupe to one fetch. */
function widgetDataKey(widget: WidgetInstance) {
  return ['widget-data', widget.type, widget.config] as const;
}

export function useWidgetData(
  widget: WidgetInstance,
  dataState?: WidgetDataState,
): UseWidgetDataReturn {
  // Custom (AI) widgets render from their embedded spec — never fetch.
  const isCustom = widget.type === 'custom';
  // A forced non-'data' override skips the network entirely.
  const forcedOverride = dataState !== undefined && dataState !== 'data';
  const enabled = !isCustom && !forcedOverride;

  const query: UseQueryResult<WidgetData> = useQuery({
    queryKey: widgetDataKey(widget),
    queryFn: () => fetchWidgetData({ source: widget.type, config: widget.config }),
    enabled,
  });

  // ─── Edit-mode forced state ───────────────────────────────────────────────
  if (forcedOverride) {
    return {
      data: dataState === 'empty' ? emptyDataFor(widget) : undefined,
      isLoading: dataState === 'loading',
      isError: dataState === 'error',
      refetch: () => {},
    };
  }

  // ─── Custom widget: return the embedded spec ──────────────────────────────
  if (isCustom) {
    const spec = (widget.config as { spec?: unknown }).spec;
    return {
      data: spec as WidgetData | undefined,
      isLoading: false,
      isError: false,
      refetch: () => {},
    };
  }

  return {
    data: query.data,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: () => {
      void query.refetch();
    },
  };
}

/** A type-appropriate empty payload so the 'empty' preview renders cleanly. */
function emptyDataFor(widget: WidgetInstance): WidgetData {
  if (widget.type.startsWith('list.')) return { rows: [] };
  if (widget.type.startsWith('feed.')) return { rows: [] };
  if (widget.type.startsWith('chart.')) return { labels: [], values: [], chartType: 'bar' };
  // kpi.* (and anything else) → a blank metric.
  return { value: '—', label: '' };
}
