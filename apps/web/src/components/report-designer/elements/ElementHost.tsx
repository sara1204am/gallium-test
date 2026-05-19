'use client';

// Report Designer — element renderer dispatcher (RD-2).
//
// `<ElementHost>` is the typed seam RD-1's banded canvas mounts: given a
// `ReportElement` and the resolved render data, it dispatches on the
// discriminant `type` to the matching RD-2 renderer. RD-1 owns *placement*
// (the absolute `x/y/w/h` box, drag handles, selection chrome); `<ElementHost>`
// owns *content*.
//
// RD-1's canvas mounts `<ElementHost>` (via `element-slots.tsx`) inside its
// positioned element wrapper, supplying `data` from the canvas `dataSources` +
// query results + the band's detail-row context. On the editing canvas, where
// there is no result set, callers pass column metadata only.

import type { ReportElement } from '@ga10/shared';

import type { ElementRenderData, ElementRenderMode } from './types';
import { EMPTY_RENDER_DATA } from './types';
import { LabelRenderer } from './LabelRenderer';
import { FieldRenderer } from './FieldRenderer';
import { TableRenderer } from './TableRenderer';
import { ChartRenderer } from './ChartRenderer';
import { KpiRenderer } from './KpiRenderer';
import { ImageRenderer } from './ImageRenderer';
import { ShapeRenderer } from './ShapeRenderer';
import { SubreportRenderer } from './SubreportRenderer';
import { PageBreakRenderer } from './PageBreakRenderer';

/** Props for the element dispatcher. */
export interface ElementHostProps {
  /** The typed element to render. */
  element: ReportElement;
  /** Resolved render data; defaults to the empty "no data bound" object. */
  data?: ElementRenderData;
  /** Selection affordance flag from RD-1's canvas. */
  selected?: boolean;
  /** Designer placeholder mode vs. faithful preview. */
  mode?: ElementRenderMode;
}

/**
 * Dispatch a {@link ReportElement} to its RD-2 renderer. The `switch` is
 * exhaustive over the discriminated union — a new element variant fails the
 * `never` check until a renderer is added.
 */
export function ElementHost({
  element,
  data = EMPTY_RENDER_DATA,
  selected = false,
  mode = 'design',
}: ElementHostProps): React.JSX.Element {
  switch (element.type) {
    case 'label':
    case 'text':
      return (
        <LabelRenderer element={element} data={data} selected={selected} mode={mode} />
      );
    case 'field':
      return (
        <FieldRenderer element={element} data={data} selected={selected} mode={mode} />
      );
    case 'table':
      return (
        <TableRenderer element={element} data={data} selected={selected} mode={mode} />
      );
    case 'chart':
      return (
        <ChartRenderer element={element} data={data} selected={selected} mode={mode} />
      );
    case 'kpi':
      return (
        <KpiRenderer element={element} data={data} selected={selected} mode={mode} />
      );
    case 'image':
      return (
        <ImageRenderer element={element} data={data} selected={selected} mode={mode} />
      );
    case 'shape':
      return (
        <ShapeRenderer element={element} data={data} selected={selected} mode={mode} />
      );
    case 'subreport':
      return (
        <SubreportRenderer
          element={element}
          data={data}
          selected={selected}
          mode={mode}
        />
      );
    case 'pageBreak':
      return (
        <PageBreakRenderer
          element={element}
          data={data}
          selected={selected}
          mode={mode}
        />
      );
    default: {
      // Exhaustiveness guard — adding a ReportElement variant without a
      // renderer here is a compile error.
      const _never: never = element;
      return _never;
    }
  }
}
