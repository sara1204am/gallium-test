// Dashboard Builder — widget registry.
//
// Maps every `WidgetType` to its render kind, default size, catalog entry, and
// a render function that turns a resolved widget-data payload into a ReactNode.
// `WidgetFrame` reads this to pick the loading-skeleton shape and the data
// renderer. `kind`/`defaultSize`/`catalog` are sourced from `CATALOG_BY_TYPE`
// (the shared 14-entry catalog); `custom` (AI) widgets are handled specially —
// their kind is derived from the spec at render time.

import type { ReactNode } from 'react';
import { createElement } from 'react';

import {
  CATALOG_BY_TYPE,
  type AiWidgetSpec,
  type ChartData,
  type FeedData,
  type KpiData,
  type ListData,
  type WidgetCatalogEntry,
  type WidgetInstance,
  type WidgetKind,
  type WidgetSize,
  type WidgetType,
} from '@ga10/shared';

import { ActivityFeedWidget } from './ActivityFeedWidget';
import { ChartWidget } from './ChartWidget';
import { CustomWidget } from './CustomWidget';
import { KpiCardWidget } from './KpiCardWidget';
import { RecentListWidget } from './RecentListWidget';

/** Any resolved widget-data payload (the union the data hook returns). */
export type WidgetPayload = KpiData | ListData | ChartData | FeedData | AiWidgetSpec;

/** Props every registry render fn receives. */
export interface WidgetRenderProps {
  widget: WidgetInstance;
  data: WidgetPayload | undefined;
  view: boolean;
}

/** A registry entry — render kind, default size, catalog meta, renderer. */
export interface WidgetRegistryEntry {
  kind: WidgetKind;
  defaultSize: WidgetSize;
  catalog?: WidgetCatalogEntry;
  render: (props: WidgetRenderProps) => ReactNode;
}

const KIND_RENDERERS: Record<
  WidgetKind,
  (props: WidgetRenderProps) => ReactNode
> = {
  kpi: ({ widget, data, view }) =>
    createElement(KpiCardWidget, { widget, data: data as KpiData, view }),
  list: ({ widget, data, view }) =>
    createElement(RecentListWidget, { widget, data: data as ListData, view }),
  chart: ({ data }) => createElement(ChartWidget, { data: data as ChartData }),
  feed: ({ data }) => createElement(ActivityFeedWidget, { data: data as FeedData }),
  custom: ({ data, view }) =>
    createElement(CustomWidget, { spec: data as AiWidgetSpec | undefined, view }),
};

/** The render kind a `custom` widget's spec resolves to (for the skeleton). */
export function customKindFromSpec(spec: AiWidgetSpec | undefined): WidgetKind {
  if (!spec) return 'kpi';
  if (spec.viz === 'metric') return 'kpi';
  if (spec.viz === 'list') return 'list';
  return 'chart';
}

/** Build the registry from the shared catalog (+ the special `custom` entry). */
function buildRegistry(): Record<WidgetType, WidgetRegistryEntry> {
  const out = {} as Record<WidgetType, WidgetRegistryEntry>;
  for (const entry of Object.values(CATALOG_BY_TYPE)) {
    if (!entry) continue;
    out[entry.type] = {
      kind: entry.kind,
      defaultSize: entry.defaultSize,
      catalog: entry,
      render: KIND_RENDERERS[entry.kind],
    };
  }
  // AI custom widgets carry no catalog entry; kind is resolved per-spec.
  out.custom = {
    kind: 'custom',
    defaultSize: 'M',
    render: KIND_RENDERERS.custom,
  };
  return out;
}

/** Widget registry keyed by `WidgetType`. */
export const WIDGET_REGISTRY: Record<WidgetType, WidgetRegistryEntry> =
  buildRegistry();

/** Look up a registry entry, falling back to the `custom` entry. */
export function registryEntry(type: WidgetType): WidgetRegistryEntry {
  return WIDGET_REGISTRY[type] ?? WIDGET_REGISTRY.custom;
}
