'use client';

// Report Designer — cross-area slot adapters (RD-1 ⇄ RD-2).
//
// RD-1 owns the canvas, bands, palette, inspector shell and preview. RD-2 owns
// the element RENDERERS (`elements/`) and the per-element property + data-binding
// editors (`binding/`).
//
// These two slot components are the integration seam. RD-1's canvas and
// inspector shell mount <ElementHost> / <ElementInspectorSlot> with the
// RD-1-side prop shape; each adapter maps that shape onto RD-2's component
// contract and delegates. Keeping the seam here means RD-1's call sites
// (`canvas/CanvasElement.tsx`, `inspector/ElementInspector.tsx`) never change.

import type { ColumnMeta, ReportCanvas, ReportElement } from '@ga10/shared';

import { ElementInspector } from './binding/ElementInspector';
import type { SubreportOption } from './binding/SubreportPropsEditor';
import { ElementHost as ElementRenderer } from './elements/ElementHost';
import type { ElementRenderData, InspectorDataSource } from './elements/types';

// ─── <ElementHost> ───────────────────────────────────────────────────────────

/**
 * Props RD-1's banded canvas passes for one element. RD-1 positions the host
 * absolutely within the band; the host owns the element's visual content.
 */
export interface ElementHostProps {
  /** The element model to render — a member of the `ReportElement` union. */
  element: ReportElement;
  /** The full canvas (data sources, variables) for binding resolution. */
  canvas: ReportCanvas;
  /** Column metadata per data source, keyed by `DataSource.id`. */
  columnsBySource: Record<string, ColumnMeta[]>;
  /** True while the element is the selected one. */
  selected: boolean;
  /** Designer mode — the editing canvas always renders in `'design'`. */
  mode: 'design';
}

/**
 * Draw one canvas element via RD-2's renderer dispatcher. On the editing
 * canvas there is no query result set, so the render data carries only the
 * per-data-source column metadata (which drives headers and the formatting
 * placeholders the renderers show in design mode).
 */
export function ElementHost({
  element,
  columnsBySource,
  selected,
}: ElementHostProps) {
  const data: ElementRenderData = {
    rowsByDataSource: {},
    variableValues: {},
    columnsByDataSource: columnsBySource,
  };
  return (
    <ElementRenderer
      element={element}
      data={data}
      selected={selected}
      mode="design"
    />
  );
}

// ─── <ElementInspectorSlot> ──────────────────────────────────────────────────

/**
 * Props RD-1's inspector shell passes. The shell already renders band-agnostic
 * geometry + band assignment; this slot mounts RD-2's element-specific property
 * and data-binding editors.
 */
export interface ElementInspectorSlotProps {
  /** The selected element being edited. */
  element: ReportElement;
  /** The full canvas — RD-2 reads `dataSources` / `variables` for binding. */
  canvas: ReportCanvas;
  /** Column metadata per data source, keyed by `DataSource.id`. */
  columnsBySource: Record<string, ColumnMeta[]>;
  /** Other reports embeddable as subreports (SD-5) — feeds the subreport picker. */
  availableReports?: SubreportOption[];
  /**
   * Commit a patch to the element. The patch is a partial of the SAME
   * discriminated-union member — RD-2 never patches `type`.
   */
  onChange: (patch: Partial<ReportElement>) => void;
}

/**
 * Mount RD-2's element-property + data-binding editor. The inspector's
 * data-source view is the canvas `dataSources` joined to their column metadata.
 */
export function ElementInspectorSlot({
  element,
  canvas,
  columnsBySource,
  availableReports,
  onChange,
}: ElementInspectorSlotProps) {
  const dataSources: InspectorDataSource[] = canvas.dataSources.map((ds) => ({
    id: ds.id,
    queryKey: ds.queryKey,
    columns: columnsBySource[ds.id] ?? [],
  }));
  return (
    <ElementInspector
      element={element}
      onChange={onChange}
      dataSources={dataSources}
      variables={canvas.variables}
      availableReports={availableReports}
    />
  );
}
