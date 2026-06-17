// Deterministic table pagination shared by BOTH report engines (the @react-pdf
// frontend engine and the Puppeteer/HTML backend renderer).
//
// The report canvas is an absolute-positioned, fixed-height page model, so a table
// with more rows than fit in its box used to be clipped. This pass splits an
// overflowing table into row slices: the first slice stays in place on the original
// page, and the remaining rows continue on freshly inserted pages (the table header
// repeats, the totals row prints only on the last slice). Everything else on the
// page (title, charts, KPIs) stays on the first page only.
//
// It is a PURE function of (canvas, data): the renderers just honour the per-slice
// `props.rowRange` / `props.tableSliceLast` markers it writes onto table clones.

import type { CanvasElement, CanvasPage, CanvasState } from '../types/reports';
import { PAGE_SIZES_PT } from './canvas-elements';

const DEFAULT_MARGIN = 40;

/** Estimated rendered row height (px/pt). Conservative (slightly tall) so we err
 *  toward fewer rows per page and never overflow the box back into clipping. */
function rowHeight(el: CanvasElement): number {
  const fs = el.style?.fontSize ?? 9;
  return fs * 1.3 + 8;
}

function hasHeader(el: CanvasElement): boolean {
  return el.props['showHeader'] !== false;
}

/** How many data rows fit in a box of the given height (minus the header row). */
function capacityFor(el: CanvasElement, boxH: number): number {
  const rh = rowHeight(el);
  const headerH = hasHeader(el) ? rh : 0;
  return Math.max(1, Math.floor((boxH - headerH) / rh));
}

function tableRows(el: CanvasElement, data: Record<string, unknown[]>): number {
  const dsId = el.props['datasourceId'] as string | undefined;
  const rows = (dsId ? data[dsId] : undefined) ?? (el.props['rows'] as unknown[] | undefined) ?? [];
  return Array.isArray(rows) ? rows.length : 0;
}

/** Top/bottom of the printable body in absolute page coords, excluding the
 *  header/footer bands and the page margins. el.x/el.y are absolute page
 *  coordinates (the designer + both engines treat them that way). */
function pageBody(page: CanvasPage, headerH: number, footerH: number): { top: number; bottom: number } {
  const [pw, ph] = PAGE_SIZES_PT[page.size] ?? PAGE_SIZES_PT.A4;
  const pageH = page.orientation === 'landscape' ? pw : ph;
  const top = page.margins?.top ?? DEFAULT_MARGIN;
  const bottom = page.margins?.bottom ?? DEFAULT_MARGIN;
  return { top: top + headerH, bottom: pageH - bottom - footerH };
}

function zoneHeight(zone: { enabled?: boolean; height?: number } | undefined): number {
  return zone?.enabled ? zone.height ?? 0 : 0;
}

function withSlice(el: CanvasElement, start: number, end: number, last: boolean, patch?: Partial<CanvasElement>): CanvasElement {
  return {
    ...el,
    ...patch,
    props: { ...el.props, rowRange: [start, end], tableSliceLast: last },
  };
}

/**
 * Expand a canvas so every table that overflows its box continues on new pages.
 * Returns a new CanvasState (pure — input untouched). Tables that fit are left
 * exactly as-is (no `rowRange` added), so non-paginated rendering is unchanged.
 *
 * Only the FIRST overflowing table on a page is paginated — the common report
 * shape is one detail table per page; a second overflowing table on the same page
 * keeps current behaviour (clipped) rather than producing an ambiguous interleaving.
 */
export function paginateCanvasTables(canvas: CanvasState, data: Record<string, unknown[]>): CanvasState {
  const headerH = zoneHeight(canvas.header);
  const footerH = zoneHeight(canvas.footer);
  const pages: CanvasPage[] = [];

  for (const page of canvas.pages) {
    const body = pageBody(page, headerH, footerH);

    // A table overflows when its rows don't fit in the space from its position
    // down to the body bottom (not just its own box) — so on page 1 it grows to
    // fill the page before spilling over.
    const table = page.elements.find(
      (e) => e.type === 'table' && e.visible !== false &&
        tableRows(e, data) > capacityFor(e, Math.max(rowHeight(e), body.bottom - e.y)),
    );

    if (!table) {
      pages.push(page);
      continue;
    }

    const total = tableRows(table, data);
    const firstAvailH = Math.max(rowHeight(table), body.bottom - table.y);
    const firstCap = capacityFor(table, firstAvailH);

    // Page 1: the table grows to fill from its position to the body bottom and
    // shows the first slice (totals deferred to the last slice).
    pages.push({
      ...page,
      elements: page.elements.map((e) => (e.id === table.id ? withSlice(e, 0, firstCap, false, { h: firstAvailH }) : e)),
    });

    // Continuation pages: table-only, from the body top (below the header band,
    // inside the top margin) down to the body bottom (above the footer band).
    const contAvailH = Math.max(rowHeight(table), body.bottom - body.top);
    const contCap = capacityFor(table, contAvailH);
    let start = firstCap;
    let guard = 0;
    while (start < total && guard++ < 2000) {
      const end = Math.min(total, start + contCap);
      const last = end >= total;
      pages.push({
        ...page,
        id: `${page.id}__c${start}`,
        elements: [withSlice(table, start, end, last, { id: `${table.id}__c${start}`, x: table.x, y: body.top, h: contAvailH })],
      });
      start = end;
    }
  }

  return { ...canvas, pages };
}

/**
 * Read the `[start, end)` row slice a renderer should display for a table element
 * (the whole array when the table was not paginated). `tableSliceLast` tells the
 * renderer whether to print the totals row.
 */
export function tableRowSlice<T>(el: CanvasElement, rows: T[]): { rows: T[]; isLastSlice: boolean } {
  const range = el.props['rowRange'] as [number, number] | undefined;
  if (!range) return { rows, isLastSlice: true };
  return { rows: rows.slice(range[0], range[1]), isLastSlice: el.props['tableSliceLast'] === true };
}
