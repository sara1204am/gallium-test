import { describe, expect, it } from 'vitest';
import type { CanvasElement, CanvasPage, CanvasState, CanvasZone } from '../types/reports';
import { paginateCanvasTables, tableRowSlice } from './table-pagination';

function el(partial: Partial<CanvasElement> & Pick<CanvasElement, 'type'>): CanvasElement {
  return {
    id: partial.id ?? 'el', type: partial.type,
    x: partial.x ?? 0, y: partial.y ?? 0, w: partial.w ?? 400, h: partial.h ?? 100,
    locked: false, visible: partial.visible ?? true,
    style: partial.style, props: partial.props ?? {},
  };
}
function page(elements: CanvasElement[], over: Partial<CanvasPage> = {}): CanvasPage {
  return {
    id: over.id ?? 'p1', size: over.size ?? 'A4', orientation: over.orientation ?? 'portrait',
    margins: over.margins ?? { top: 40, right: 40, bottom: 40, left: 40 }, elements,
  };
}
function canvas(pages: CanvasPage[], zones: { header?: CanvasZone; footer?: CanvasZone } = {}): CanvasState {
  return { schemaVersion: 1, pages, selectedPageId: null, selectedElementIds: [], ...zones };
}
const rowsN = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i, v: i }));
const tableEl = (over: Partial<CanvasElement> = {}) =>
  el({ type: 'table', id: 't', style: { fontSize: 9 }, props: { datasourceId: 'ds', columns: [{ field: 'v' }] }, ...over });

describe('paginateCanvasTables', () => {
  it('leaves a table that fits on the page untouched (no rowRange, no extra pages)', () => {
    const out = paginateCanvasTables(canvas([page([tableEl({ h: 300 })])]), { ds: rowsN(20) });
    expect(out.pages).toHaveLength(1);
    expect(out.pages[0]!.elements[0]!.props['rowRange']).toBeUndefined();
  });

  it('grows the page-1 table to fill from its position to the page bottom', () => {
    const out = paginateCanvasTables(canvas([page([tableEl({ y: 100, h: 60 })])]), { ds: rowsN(100) });
    const t0 = out.pages[0]!.elements.find((e) => e.id === 't')!;
    // A4 portrait body bottom ≈ 841.89 - 40 = 801.89; table at y=100 → grows to ≈702.
    expect(t0.h).toBeGreaterThan(600);
    expect(t0.props['rowRange']).toBeDefined();
  });

  it('splits an overflowing table across pages, covering every row once, totals last', () => {
    const out = paginateCanvasTables(canvas([page([tableEl({ y: 0, h: 100 })])]), { ds: rowsN(100) });
    expect(out.pages.length).toBeGreaterThan(1);

    const ranges: [number, number][] = [];
    let lastFlags = 0;
    for (const p of out.pages) {
      for (const e of p.elements) {
        if (e.type === 'table' && e.props['rowRange']) {
          ranges.push(e.props['rowRange'] as [number, number]);
          if (e.props['tableSliceLast'] === true) lastFlags++;
        }
      }
    }
    ranges.sort((a, b) => a[0] - b[0]);
    expect(ranges[0]![0]).toBe(0);
    expect(ranges[ranges.length - 1]![1]).toBe(100);
    for (let i = 1; i < ranges.length; i++) expect(ranges[i]![0]).toBe(ranges[i - 1]![1]); // contiguous
    expect(lastFlags).toBe(1);
  });

  it('continuation pages start below the top margin AND the header band (respect the margin)', () => {
    const header: CanvasZone = { enabled: true, height: 50, elements: [] };
    const out = paginateCanvasTables(canvas([page([tableEl({ y: 60, h: 80 })])], { header }), { ds: rowsN(120) });
    const cont = out.pages.slice(1);
    expect(cont.length).toBeGreaterThan(0);
    for (const p of cont) {
      // body top = margin.top(40) + header.height(50) = 90.
      expect(p.elements[0]!.y).toBe(90);
    }
  });

  it('keeps non-table elements only on the first page; continuation pages are table-only', () => {
    const title = el({ type: 'text', id: 'title', y: 0, props: { content: 'Hi' } });
    const out = paginateCanvasTables(canvas([page([title, tableEl({ y: 30, h: 80 })])]), { ds: rowsN(150) });
    expect(out.pages[0]!.elements.some((e) => e.id === 'title')).toBe(true);
    for (const p of out.pages.slice(1)) {
      expect(p.elements.every((e) => e.type === 'table')).toBe(true);
    }
  });

  it('tableRowSlice returns the whole array (isLastSlice) when not paginated', () => {
    expect(tableRowSlice(el({ type: 'table' }), rowsN(5))).toEqual({ rows: rowsN(5), isLastSlice: true });
  });
});
