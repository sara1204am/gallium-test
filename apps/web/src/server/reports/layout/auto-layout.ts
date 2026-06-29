import type { CanvasElement, CanvasPage, CanvasState } from '@ga10/shared';
import type { LayoutSpec, LayoutBlock, CellFormat } from './layout-spec';
import { resolveChartType, type ColumnKind } from './chart-heuristics';
import { computeColumnWidths } from './column-widths';

// Deterministic auto-layout engine: turns a semantic LayoutSpec into a CanvasState
// with exact geometry. Blocks flow top-to-bottom inside the printable area; the
// engine advances a Y cursor and never overlaps. Content that overflows a page
// starts a new one. This is what eliminates the overlap problem — the AI never
// produces coordinates, the engine does, and the engine cannot overlap.

// ─── Page geometry (pt) ──────────────────────────────────────────────────────────
// PAGE/PRINT dimensions are derived per-call from the requested page size +
// orientation inside buildCanvasFromSpec. ROW_H/KPI_H/CHART_H/GAP are derived from
// the requested density. These are the size/density-independent constants.
const MARGIN = 40;
const COL_GAP = 12;                        // horizontal gap between side-by-side items
const HEADER_H = 50;
const FOOTER_H = 30;

// Base page sizes in pt (portrait). Landscape swaps width/height.
const PAGE_SIZES: Record<string, [number, number]> = {
  A4: [595, 842],
  Letter: [612, 792],
  Legal: [612, 1008],
};

export interface AutoLayoutColumn {
  key: string;
  label: string;
  type: ColumnKind;
  /** Calculated columns carry a `{{field}}`-arithmetic expression (evaluated per row). */
  isCalculated?: boolean;
  expression?: string;
}

export interface AutoLayoutOptions {
  columns: AutoLayoutColumn[];
  sampleData?: Record<string, unknown>[];
  /** Datasource id bound to data-driven elements (table/chart). */
  datasourceId: string;
  /** Single-record (detail) reports bind text by field; multi-row use tables/charts. */
  rowMode?: 'single' | 'multiple';
  /** Page orientation for the generated pages (default 'portrait'). */
  orientation?: 'portrait' | 'landscape';
  /** Page size (default 'A4'). */
  pageSize?: 'A4' | 'Letter' | 'Legal';
  /** Vertical density: 'compact' shrinks rows/cards/gaps (default 'comfortable'). */
  density?: 'comfortable' | 'compact';
}

const DARK = '#1f2937';
const GRAY = '#6b7280';

export function buildCanvasFromSpec(spec: LayoutSpec, opts: AutoLayoutOptions): CanvasState {
  const primary = spec.primaryColor ?? '#4f46e5';

  // Page geometry, derived from page size + orientation. The block renderers below
  // close over these locals.
  const orientation: 'portrait' | 'landscape' = opts.orientation === 'landscape' ? 'landscape' : 'portrait';
  const pageSize = opts.pageSize ?? 'A4';
  const [baseW, baseH] = PAGE_SIZES[pageSize] ?? PAGE_SIZES.A4!;
  const [PAGE_W, PAGE_H] = orientation === 'landscape' ? [baseH, baseW] : [baseW, baseH];
  const PRINT_X = MARGIN;
  const PRINT_W = PAGE_W - MARGIN * 2;
  const PRINT_TOP = MARGIN;
  const PRINT_BOTTOM = PAGE_H - MARGIN;

  // Density-driven block metrics (the renderers close over these).
  const compact = opts.density === 'compact';
  const GAP = compact ? 10 : 16;     // vertical gap between blocks
  const ROW_H = compact ? 18 : 22;   // table/detail row height
  const KPI_H = compact ? 46 : 56;
  const CHART_H = compact ? 160 : 200;
  const typeOf = new Map(opts.columns.map((c) => [c.key, c.type] as const));
  const getType = (f: string): ColumnKind | undefined => typeOf.get(f);

  let idCounter = 0;
  const nextId = (kind: string) => `el-${kind}-${++idCounter}`;

  const el = (
    type: CanvasElement['type'],
    x: number, y: number, w: number, h: number,
    props: Record<string, unknown>,
    style: CanvasElement['style'] = {},
    binding?: string,
  ): CanvasElement => ({
    id: nextId(type), type, x, y, w, h, locked: false, visible: true, props, style,
    ...(binding ? { binding } : {}),
  });

  const pages: CanvasPage[] = [];
  let current: CanvasElement[] = [];
  let cursorY = PRINT_TOP;

  const newPage = () => {
    pages.push({
      id: `page_${pages.length + 1}`,
      size: pageSize, orientation,
      margins: { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN },
      elements: current,
    });
    current = [];
    cursorY = PRINT_TOP;
  };

  // Ensure `height` fits below the cursor; otherwise break to a new page.
  const ensureSpace = (height: number) => {
    if (cursorY + height > PRINT_BOTTOM && current.length > 0) {
      newPage();
    }
  };

  const fmtStyle = (bold = false, size = 11, color = DARK): CanvasElement['style'] => ({
    fontSize: size, ...(bold ? { fontWeight: 'bold' as const } : {}), color,
  });

  // ── Block renderers ──────────────────────────────────────────────────────────

  function renderKpiRow(items: { field: string; label: string; format?: CellFormat }[]) {
    ensureSpace(KPI_H);
    const n = items.length;
    const cardW = (PRINT_W - COL_GAP * (n - 1)) / n;
    items.forEach((it, i) => {
      const x = PRINT_X + i * (cardW + COL_GAP);
      // role:'kpi' tags the card background so the copilot can target "los kpi".
      current.push(el('shape', x, cursorY, cardW, KPI_H, { role: 'kpi' }, { backgroundColor: '#f5f3ff', borderWidth: 1, borderColor: '#ddd6fe', borderRadius: 6 }));
      current.push(el('text', x + 8, cursorY + 8, cardW - 16, 14, { content: it.label }, fmtStyle(false, 9, GRAY)));
      current.push(el('text', x + 8, cursorY + 24, cardW - 16, 22, { content: '—', datasourceId: opts.datasourceId, format: it.format ?? 'text' }, fmtStyle(true, 18, primary), it.field));
    });
    cursorY += KPI_H + GAP;
  }

  function renderTable(block: Extract<LayoutBlock, { type: 'table' }>) {
    const sampleRows = (opts.sampleData ?? []).length;
    const bodyRows = Math.min(Math.max(sampleRows, 6), 24); // estimate; engine caps height
    const tableH = ROW_H * (bodyRows + 1) + (block.showTotals ? ROW_H : 0);
    ensureSpace(Math.min(tableH, PRINT_BOTTOM - PRINT_TOP));
    const widths = computeColumnWidths(
      block.columns.map((c) => ({ field: c.field, header: c.header, format: c.format })),
      opts.sampleData, PRINT_W,
    );
    const colMeta = new Map(opts.columns.map((c) => [c.key, c] as const));
    const columns = block.columns.map((c, i) => {
      const meta = colMeta.get(c.field);
      return {
        field: c.field,
        // Prefer the wizard's column label as the header — the AI sometimes echoes
        // the raw key (e.g. `_calc_123`) for calculated columns.
        header: meta?.label ?? c.header,
        width: widths[i] ?? Math.floor(PRINT_W / block.columns.length),
        format: c.format ?? 'text', visible: true,
        // Carry the calc expression so the renderers evaluate it per row.
        ...(meta?.expression ? { expression: meta.expression } : {}),
      };
    });
    const props: Record<string, unknown> = {
      datasourceId: opts.datasourceId, columns, striped: true, showHeader: true,
      ...(block.groupBy ? { groupBy: block.groupBy } : {}),
      ...(block.showTotals ? { showTotals: true } : {}),
    };
    const h = Math.min(tableH, PRINT_BOTTOM - cursorY);
    current.push(el('table', PRINT_X, cursorY, PRINT_W, h, props, { fontSize: 9 }));
    cursorY += h + GAP;
  }

  function renderChart(block: Extract<LayoutBlock, { type: 'chart' }>) {
    ensureSpace(CHART_H + (block.title ? 20 : 0));
    if (block.title) {
      current.push(el('text', PRINT_X, cursorY, PRINT_W, 16, { content: block.title }, fmtStyle(true, 12, DARK)));
      cursorY += 20;
    }
    const chartType = resolveChartType(block.chartType, { xField: block.xField, yField: block.yField, getType, sampleData: opts.sampleData });
    current.push(el('chart', PRINT_X, cursorY, PRINT_W, CHART_H, {
      datasourceId: opts.datasourceId, chartType, xField: block.xField, yField: block.yField, baseColor: primary,
    }));
    cursorY += CHART_H + GAP;
  }

  function renderFields(block: Extract<LayoutBlock, { type: 'fields' }>) {
    const perRow = block.columns ?? 2;
    const cellW = (PRINT_W - COL_GAP * (perRow - 1)) / perRow;
    block.items.forEach((it, i) => {
      const col = i % perRow;
      if (col === 0) ensureSpace(ROW_H + 14);
      const x = PRINT_X + col * (cellW + COL_GAP);
      current.push(el('text', x, cursorY, cellW, 12, { content: it.label }, fmtStyle(false, 9, GRAY)));
      current.push(el('text', x, cursorY + 13, cellW, 16, { content: '—', datasourceId: opts.datasourceId, format: it.format ?? 'text' }, fmtStyle(false, 11, DARK), it.field));
      if (col === perRow - 1 || i === block.items.length - 1) cursorY += ROW_H + 14;
    });
    cursorY += GAP;
  }

  function renderText(block: Extract<LayoutBlock, { type: 'text' }>) {
    const lines = Math.ceil(block.content.length / 90) || 1;
    const h = (block.heading ? 22 : 14) * lines;
    ensureSpace(h);
    current.push(el('text', PRINT_X, cursorY, PRINT_W, h, { content: block.content },
      block.heading ? fmtStyle(true, 16, DARK) : fmtStyle(false, 11, DARK)));
    cursorY += h + GAP;
  }

  // ── Flow the blocks ────────────────────────────────────────────────────────────
  for (const block of spec.blocks) {
    switch (block.type) {
      case 'kpiRow': renderKpiRow(block.items); break;
      case 'table': renderTable(block); break;
      case 'chart': renderChart(block); break;
      case 'fields': renderFields(block); break;
      case 'text': renderText(block); break;
      case 'spacer': cursorY += block.height; break;
    }
  }
  newPage(); // flush the last page

  // ── Shared header (title) + footer (page number) ────────────────────────────────
  const header = {
    enabled: true, height: HEADER_H,
    elements: [
      el('text', PRINT_X, 12, PRINT_W, 22, { content: spec.title }, fmtStyle(true, 18, primary)),
      ...(spec.subtitle ? [el('text', PRINT_X, 34, PRINT_W, 12, { content: spec.subtitle }, fmtStyle(false, 9, GRAY))] : []),
    ],
  };
  const footer = {
    enabled: true, height: FOOTER_H,
    elements: [
      el('page-number', PRINT_W - 80, 8, 80 + PRINT_X, 12, { prefix: 'Página ', format: 'n/total' }, { fontSize: 9, color: GRAY, textAlign: 'right' as const }),
    ],
  };

  return {
    schemaVersion: 1,
    pages,
    selectedPageId: pages[0]?.id ?? null,
    selectedElementIds: [],
    theme: { primaryColor: primary, fontFamily: 'Inter' },
    header,
    footer,
  };
}
