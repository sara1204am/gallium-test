// Report Designer — element rendering contracts (RD-2).
//
// The typed seam between RD-1's banded canvas and RD-2's element renderers.
// RD-1 owns `<ElementHost>` placement (absolute positioning inside a band) and
// supplies the resolved data; RD-2 owns the per-`ReportElement.type` renderer
// that draws the element's canvas representation.
//
// Code in this directory imports ONLY from `@ga10/shared` (the UX-0 contract)
// and from this file — never from RD-1 internals. `element-slots.tsx` adapts
// `<ElementHost>` into RD-1's canvas context.

import type {
  ChartElement,
  ColumnMeta,
  ImageElement,
  KpiElement,
  LabelElement,
  ReportElement,
  ReportFieldElement,
  ShapeElement,
  SubreportElement,
  TableElement,
  PageBreakElement,
  Variable,
} from '@ga10/shared';

/** A single data-source row — opaque column-keyed values. */
export type ReportRow = Record<string, unknown>;

/**
 * The data a renderer needs to draw a *live preview* of an element. RD-1 builds
 * this from the canvas `dataSources` + query results and the band context, then
 * passes it down through `<ElementHost>`.
 *
 * In the designer the rows are a small sample (the query's first N rows); the
 * server renderer (RD-3) uses the same element renderers' logic against the
 * full result set.
 */
export interface ElementRenderData {
  /**
   * Rows keyed by `DataSource.id`. A table/chart reads its whole `rows[dsId]`;
   * a field/label in a `detail` band reads `detailRow`.
   */
  rowsByDataSource: Record<string, ReportRow[]>;
  /**
   * The current `detail`-band row, when the element is hosted in a detail band.
   * `undefined` outside a detail band — a field then renders its placeholder.
   */
  detailRow?: ReportRow;
  /**
   * The data source `id` the host band repeats over, when in a `detail` band.
   * Used to resolve a `ColumnBinding` whose `dataSourceId` matches the band.
   */
  detailDataSourceId?: string;
  /** Resolved variable values by `Variable.name` (computed by RD-3 / preview). */
  variableValues: Record<string, number | string | null>;
  /** Column metadata per data-source id — drives formatting + headers. */
  columnsByDataSource: Record<string, ColumnMeta[]>;
}

/** An empty render-data object — the "no data bound yet" designer state. */
export const EMPTY_RENDER_DATA: ElementRenderData = {
  rowsByDataSource: {},
  variableValues: {},
  columnsByDataSource: {},
};

/**
 * Props every element renderer receives. RD-1's `<ElementHost>` positions the
 * element box (`x/y/w/h`) and renders the matching renderer with these props.
 */
export interface ElementRendererProps<E extends ReportElement = ReportElement> {
  /** The typed element to render. */
  element: E;
  /** Resolved data for a live preview. */
  data: ElementRenderData;
  /**
   * True when the element is selected in the designer — renderers may show a
   * subtle affordance. Optional; defaults to `false`.
   */
  selected?: boolean;
  /**
   * Designer vs. final-render mode. `'design'` shows placeholders for unbound
   * values and sample data; `'preview'` renders as the report will look.
   */
  mode?: ElementRenderMode;
}

/** Designer placeholder mode vs. faithful preview. */
export type ElementRenderMode = 'design' | 'preview';

/** Per-variant renderer prop aliases — used by the concrete renderer files. */
export type LabelRendererProps = ElementRendererProps<LabelElement>;
export type FieldRendererProps = ElementRendererProps<ReportFieldElement>;
export type TableRendererProps = ElementRendererProps<TableElement>;
export type ChartRendererProps = ElementRendererProps<ChartElement>;
export type KpiRendererProps = ElementRendererProps<KpiElement>;
export type ImageRendererProps = ElementRendererProps<ImageElement>;
export type ShapeRendererProps = ElementRendererProps<ShapeElement>;
export type SubreportRendererProps = ElementRendererProps<SubreportElement>;
export type PageBreakRendererProps = ElementRendererProps<PageBreakElement>;

/**
 * Props for the per-element inspector panels (the binding + property editors
 * RD-1 mounts in `<ElementInspectorSlot>`). RD-1 owns the slot chrome; RD-2
 * owns the keyed-by-`element.type` editor body.
 */
export interface ElementInspectorProps<
  E extends ReportElement = ReportElement,
> {
  /** The element currently selected on the canvas. */
  element: E;
  /** Persist a partial change back to the canvas element. */
  onChange: (patch: Partial<E>) => void;
  /** Canvas data sources available for binding (id + column metadata). */
  dataSources: InspectorDataSource[];
  /** Canvas-level computed variables available for binding. */
  variables: Variable[];
}

/**
 * A data source as the inspector pickers see it: the canvas `DataSource.id`,
 * a human label, and its bindable columns. RD-1 assembles this from the canvas
 * `dataSources` + the `runner.ts` column metadata (RD-3).
 */
export interface InspectorDataSource {
  /** Canvas-local `DataSource.id`. */
  id: string;
  /** `runner.ts` whitelist query key (shown as the picker label fallback). */
  queryKey: string;
  /** Bindable columns this data source exposes. */
  columns: ColumnMeta[];
}
