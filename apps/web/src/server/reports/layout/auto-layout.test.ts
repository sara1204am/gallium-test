import { describe, it, expect } from 'vitest';
import type { CanvasElement } from '@ga10/shared';
import { buildCanvasFromSpec, type AutoLayoutColumn } from './auto-layout';
import type { LayoutSpec } from './layout-spec';

const columns: AutoLayoutColumn[] = [
  { key: 'mes', label: 'Mes', type: 'date' },
  { key: 'region', label: 'Región', type: 'text' },
  { key: 'total', label: 'Total', type: 'currency' },
];
const sampleData = [
  { mes: '2026-01-01', region: 'Norte', total: 1200 },
  { mes: '2026-02-01', region: 'Sur', total: 980 },
];
const opts = { columns, sampleData, datasourceId: '__ds__', rowMode: 'multiple' as const };

function rectsOverlap(a: CanvasElement, b: CanvasElement): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

// Container blocks (table/chart/kpi-card shape) must never overlap each other —
// intra-block layering (text on a card) is intentional and excluded.
function assertNoBlockOverlaps(els: CanvasElement[]) {
  const blocks = els.filter((e) => e.type === 'table' || e.type === 'chart' || e.type === 'shape');
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      expect(rectsOverlap(blocks[i]!, blocks[j]!), `overlap ${blocks[i]!.id} vs ${blocks[j]!.id}`).toBe(false);
    }
  }
}

describe('buildCanvasFromSpec (auto-layout engine)', () => {
  it('flows blocks top-to-bottom with no block overlaps + fits the page', () => {
    const spec: LayoutSpec = {
      title: 'Reporte mensual',
      blocks: [
        { type: 'kpiRow', items: [{ field: 'total', label: 'Total' }, { field: 'region', label: 'Región' }] },
        { type: 'table', columns: [{ field: 'mes', header: 'Mes', format: 'date' }, { field: 'region', header: 'Región' }, { field: 'total', header: 'Total', format: 'currency' }] },
        { type: 'chart', chartType: 'bar', xField: 'mes', yField: 'total' },
      ],
    };
    const canvas = buildCanvasFromSpec(spec, opts);

    expect(canvas.pages.length).toBeGreaterThanOrEqual(1);
    for (const page of canvas.pages) {
      assertNoBlockOverlaps(page.elements);
      for (const e of page.elements) {
        expect(e.x).toBeGreaterThanOrEqual(0);
        expect(e.x + e.w).toBeLessThanOrEqual(595 + 0.5);
        expect(e.y).toBeGreaterThanOrEqual(0);
        expect(e.y + e.h).toBeLessThanOrEqual(842 + 0.5);
      }
    }
    // The chart appears below the table (stacked).
    const table = canvas.pages[0]!.elements.find((e) => e.type === 'table')!;
    const chart = canvas.pages[0]!.elements.find((e) => e.type === 'chart')!;
    expect(chart.y).toBeGreaterThanOrEqual(table.y + table.h);
  });

  it('applies the chart heuristic (date axis → line) over the suggested type', () => {
    const spec: LayoutSpec = {
      title: 'Serie',
      blocks: [{ type: 'chart', chartType: 'bar', xField: 'mes', yField: 'total' }],
    };
    const canvas = buildCanvasFromSpec(spec, opts);
    const chart = canvas.pages[0]!.elements.find((e) => e.type === 'chart')!;
    expect(chart.props['chartType']).toBe('line');
  });

  it('computes proportional table column widths that span the printable width', () => {
    const spec: LayoutSpec = {
      title: 'T',
      blocks: [{ type: 'table', columns: [{ field: 'mes', header: 'Mes' }, { field: 'region', header: 'Región' }, { field: 'total', header: 'Total', format: 'currency' }] }],
    };
    const canvas = buildCanvasFromSpec(spec, opts);
    const table = canvas.pages[0]!.elements.find((e) => e.type === 'table')!;
    const cols = table.props['columns'] as { width: number }[];
    const sum = cols.reduce((a, c) => a + c.width, 0);
    expect(sum).toBe(515); // printable width
  });

  it('breaks content across pages when it overflows', () => {
    const spec: LayoutSpec = {
      title: 'Largo',
      blocks: Array.from({ length: 6 }, () => ({ type: 'chart' as const, chartType: 'bar' as const, xField: 'region', yField: 'total' })),
    };
    const canvas = buildCanvasFromSpec(spec, opts);
    expect(canvas.pages.length).toBeGreaterThan(1);
  });

  it('carries a calculated column expression and uses its wizard label as the table header', () => {
    const calcColumns: AutoLayoutColumn[] = [
      { key: 'precio', label: 'Precio', type: 'currency' },
      { key: 'costo', label: 'Costo', type: 'currency' },
      { key: '_calc_1', label: 'Utilidad', type: 'currency', isCalculated: true, expression: '{{precio}} - {{costo}}' },
    ];
    const spec: LayoutSpec = {
      title: 'T',
      // The AI may echo the raw key as the calc column header — engine must override it.
      blocks: [{ type: 'table', columns: [
        { field: 'precio', header: 'Precio', format: 'currency' },
        { field: '_calc_1', header: '_calc_1' },
      ] }],
    };
    const canvas = buildCanvasFromSpec(spec, { columns: calcColumns, sampleData: [{ precio: 100, costo: 60 }], datasourceId: '__ds__', rowMode: 'multiple' });
    const table = canvas.pages[0]!.elements.find((e) => e.type === 'table')!;
    const cols = table.props['columns'] as { field: string; header: string; expression?: string }[];
    const calc = cols.find((c) => c.field === '_calc_1')!;
    expect(calc.header).toBe('Utilidad');                   // label, not the raw _calc_1 key
    expect(calc.expression).toBe('{{precio}} - {{costo}}'); // carried into the canvas
  });

  it('puts the title in the header and a page-number in the footer', () => {
    const spec: LayoutSpec = { title: 'Mi Reporte', blocks: [{ type: 'text', content: 'hola' }] };
    const canvas = buildCanvasFromSpec(spec, opts);
    expect(canvas.header!.elements.some((e) => e.props['content'] === 'Mi Reporte')).toBe(true);
    expect(canvas.footer!.elements.some((e) => e.type === 'page-number')).toBe(true);
  });

  it('lays out in landscape (842×595) with no overlaps and a wider printable width', () => {
    const spec: LayoutSpec = {
      title: 'L',
      blocks: [
        { type: 'kpiRow', items: [{ field: 'total', label: 'Total' }, { field: 'region', label: 'Región' }] },
        { type: 'table', columns: [{ field: 'mes', header: 'Mes' }, { field: 'region', header: 'Región' }, { field: 'total', header: 'Total', format: 'currency' }] },
      ],
    };
    const canvas = buildCanvasFromSpec(spec, { ...opts, orientation: 'landscape' });
    expect(canvas.pages[0]!.orientation).toBe('landscape');
    for (const page of canvas.pages) {
      assertNoBlockOverlaps(page.elements);
      for (const e of page.elements) {
        expect(e.x).toBeGreaterThanOrEqual(0);
        expect(e.x + e.w).toBeLessThanOrEqual(842 + 0.5);
        expect(e.y).toBeGreaterThanOrEqual(0);
        expect(e.y + e.h).toBeLessThanOrEqual(595 + 0.5);
      }
    }
    const table = canvas.pages[0]!.elements.find((e) => e.type === 'table')!;
    const cols = table.props['columns'] as { width: number }[];
    expect(cols.reduce((a, c) => a + c.width, 0)).toBe(762); // 842 − 2×40 margins
  });

  it('honors page size (Letter) and compact density', () => {
    const spec: LayoutSpec = {
      title: 'T',
      blocks: [
        { type: 'kpiRow', items: [{ field: 'total', label: 'Total' }] },
        { type: 'table', columns: [{ field: 'mes', header: 'Mes' }, { field: 'total', header: 'Total', format: 'currency' }] },
      ],
    };
    const comfy = buildCanvasFromSpec(spec, { ...opts });
    const dense = buildCanvasFromSpec(spec, { ...opts, pageSize: 'Letter', density: 'compact' });

    expect(dense.pages[0]!.size).toBe('Letter');
    const cols = dense.pages[0]!.elements.find((e) => e.type === 'table')!.props['columns'] as { width: number }[];
    expect(cols.reduce((a, c) => a + c.width, 0)).toBe(532); // Letter portrait: 612 − 80

    // Compact density lowers the KPI card height vs. comfortable.
    const kpiH = (c: typeof comfy) => c.pages[0]!.elements.find((e) => e.type === 'shape')!.h;
    expect(kpiH(dense)).toBeLessThan(kpiH(comfy));
  });
});
