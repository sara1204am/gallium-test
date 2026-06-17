import type { CanvasElement, CanvasState } from '@ga10/shared';

// Build a slim element list (page 0) for the templates-list thumbnail. We strip
// `props` down to only the keys the structural preview reads, so heavy fields
// (image data URLs, full table column configs) never reach the client payload.
// Served lazily per-row via /api/reports/templates/[id]/thumbnail so the list
// page no longer loads every template's full canvasJson on render.
export function thumbElements(canvasJson: unknown): CanvasElement[] {
  const els = (canvasJson as CanvasState | null)?.pages?.[0]?.elements;
  if (!Array.isArray(els)) return [];
  return els
    .filter((e) => e.visible !== false)
    .map((e) => ({
      id: e.id,
      type: e.type,
      x: e.x,
      y: e.y,
      w: e.w,
      h: e.h,
      locked: false,
      visible: true,
      style: e.style,
      props: {
        chartType: e.props?.['chartType'],
        baseColor: e.props?.['baseColor'],
        striped: e.props?.['striped'],
      },
    }));
}
