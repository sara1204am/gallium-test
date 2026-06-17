import type { CanvasElement } from '@ga10/shared';
import { lighten } from './header-footer-presets';

// ── Predesigned, professional full-page BODY layouts for the Layout Gallery ──────
// Each layout is a pure builder that returns rich, styled CanvasElement[] placed in
// the A4-portrait printable area. They are starting points: charts/tables carry no
// datasource (the user binds them afterwards) and text is editable Spanish
// placeholder content (matching elementConfig defaults like "Texto nuevo"). The
// visual identity — KPI cards, color bands, dividers, multi-column distribution —
// is what makes the gallery valuable. Mirrors header-footer-presets.ts conventions.

const PAGE_W = 595;
const MARGIN = 40;
const X = MARGIN;
const W = PAGE_W - MARGIN * 2; // 515
const GRAY = '#6b7280';
const FAINT = '#9ca3af';
const HAIRLINE = '#e5e7eb';
const DARK = '#111827';
const CARD_BG = '#ffffff';

export type LayoutCategory = 'profile' | 'dashboard' | 'inventory';

export interface PresetField {
  field: string;
  header: string;
  type?: string;
}

export interface LayoutContext {
  /** Report primary color (theme.primaryColor); drives accents. */
  primaryColor: string;
  /** Template name → used as the report title. */
  title: string;
  /** Real columns of the bound datasource (when one exists). Data layouts use
   *  these so they never inject phantom columns the datasource doesn't have. */
  fields?: PresetField[];
}

let _seq = 0;
function nextId(kind: string): string {
  _seq += 1;
  return `lay-${kind}-${_seq}-${crypto.randomUUID().slice(0, 8)}`;
}

function el(
  type: CanvasElement['type'],
  x: number, y: number, w: number, h: number,
  props: Record<string, unknown> = {},
  style: CanvasElement['style'] = {},
): CanvasElement {
  return { id: nextId(type), type, x, y, w, h, locked: false, visible: true, props, style };
}

// ── Reusable building blocks ─────────────────────────────────────────────────────

function title(text: string, y = 44): CanvasElement {
  return el('text', X, y, W - 120, 26, { content: text }, { fontSize: 20, fontWeight: 'bold', color: DARK });
}

function subtitle(text: string, y: number): CanvasElement {
  return el('text', X, y, W - 120, 14, { content: text }, { fontSize: 10, color: GRAY });
}

function divider(y: number, color: string, h = 2): CanvasElement {
  return el('shape', X, y, W, h, { shape: 'rectangle' }, { backgroundColor: color });
}

function sectionLabel(text: string, x: number, y: number, w: number, pc: string): CanvasElement {
  return el('text', x, y, w, 14, { content: text }, { fontSize: 12, fontWeight: 'bold', color: pc });
}

/** A KPI card: rounded panel + accent top bar + big value + caption. */
function kpiCard(
  x: number, y: number, w: number, h: number,
  accent: string, label: string, value: number,
  opts: { prefix?: string; suffix?: string; decimals?: number } = {},
): CanvasElement[] {
  return [
    el('shape', x, y, w, h, { shape: 'rectangle' },
      { backgroundColor: lighten(accent, 0.92), borderWidth: 1, borderColor: lighten(accent, 0.7), borderRadius: 8 }),
    el('shape', x, y, w, 3, { shape: 'rectangle' }, { backgroundColor: accent, borderRadius: 8 }),
    el('text', x + 12, y + 12, w - 24, 12, { content: label }, { fontSize: 9, fontWeight: 'bold', color: GRAY }),
    el('number', x + 12, y + 26, w - 24, 26,
      { value, decimals: opts.decimals ?? 0, thousandsSeparator: true, prefix: opts.prefix ?? '', suffix: opts.suffix ?? '' },
      { fontSize: 22, fontWeight: 'bold', color: accent }),
  ];
}

/** A titled white card wrapping a chart. */
function chartCard(
  x: number, y: number, w: number, h: number,
  heading: string, chartType: string, color: string,
): CanvasElement[] {
  const padX = 12;
  const headH = 26;
  return [
    el('shape', x, y, w, h, { shape: 'rectangle' },
      { backgroundColor: CARD_BG, borderWidth: 1, borderColor: HAIRLINE, borderRadius: 8 }),
    el('text', x + padX, y + 10, w - padX * 2, 14, { content: heading }, { fontSize: 11, fontWeight: 'bold', color: DARK }),
    el('chart', x + padX, y + headH + 4, w - padX * 2, h - headH - 16,
      { chartType, baseColor: color, showLegend: chartType === 'pie' || chartType === 'doughnut', legendPosition: 'bottom' }, {}),
  ];
}

/** A titled table block (placeholder columns; the user binds a datasource). */
function tableCard(
  x: number, y: number, w: number, h: number,
  pc: string, heading: string, headers: string[],
  opts: { striped?: boolean; showTotals?: boolean } = {},
): CanvasElement[] {
  const headH = heading ? 22 : 0;
  // Each column needs a unique `id` — the table column editor matches/edits/reorders
  // by it; without it every column shares `id: undefined` and editing one edits all.
  const columns = headers.map((header, i) => ({ id: crypto.randomUUID(), field: `col${i + 1}`, header, visible: true }));
  const out: CanvasElement[] = [];
  if (heading) out.push(sectionLabel(heading, x, y, w, pc));
  out.push(
    el('table', x, y + headH, w, h - headH,
      { columns, striped: opts.striped ?? true, showHeader: true, showTotals: opts.showTotals ?? false },
      { fontSize: 10 }),
  );
  return out;
}

/** A "label : value" field on one line (label left, value beside it), with a
 * hairline underneath — the building block of the detail/profile sheet. */
function fieldRow(x: number, y: number, w: number, label: string, value: string, labelW = 96): CanvasElement[] {
  return [
    el('text', x, y, labelW, 13, { content: label }, { fontSize: 8.5, fontWeight: 'bold', color: FAINT }),
    el('text', x + labelW, y, w - labelW, 13, { content: value }, { fontSize: 11, color: DARK }),
    el('shape', x, y + 19, w, 1, { shape: 'rectangle' }, { backgroundColor: HAIRLINE }),
  ];
}

function fieldColumn(x: number, y: number, w: number, rows: Array<[string, string]>, rowH = 34): CanvasElement[] {
  return rows.flatMap((r, i) => fieldRow(x, y + i * rowH, w, r[0], r[1]));
}

// ── Profile / record layouts ──────────────────────────────────────────────────────

function buildDetailRecord(ctx: LayoutContext): CanvasElement[] {
  const pc = ctx.primaryColor;
  const colGap = 30;
  const colW = (W - colGap) / 2; // 242.5
  const leftX = X;
  const rightX = X + colW + colGap;
  const rowH = 34;

  const out: CanvasElement[] = [
    // ── Header: soft band + accent bar + framed photo + name ──
    el('shape', 0, 0, PAGE_W, 160, { shape: 'rectangle' }, { backgroundColor: lighten(pc, 0.96) }),
    el('shape', 0, 0, PAGE_W, 6, { shape: 'rectangle' }, { backgroundColor: pc }),
    el('shape', X, 40, 116, 116, { shape: 'rectangle' }, { backgroundColor: '#ffffff', borderWidth: 1, borderColor: lighten(pc, 0.6), borderRadius: 12 }),
    el('image', X + 8, 48, 100, 100, { src: '', fit: 'cover' }, {}),
    el('text', X + 134, 54, W - 134, 26, { content: ctx.title }, { fontSize: 22, fontWeight: 'bold', color: DARK }),
    el('text', X + 134, 84, W - 134, 14, { content: 'Cargo / categoría' }, { fontSize: 11, color: GRAY }),
    el('shape', X + 134, 106, 44, 3, { shape: 'rectangle' }, { backgroundColor: pc, borderRadius: 2 }),

    // ── Description ──
    sectionLabel('Descripción', X, 180, W, pc),
    el('text', X, 198, W, 42, { content: 'Descripción del registro. Resumen breve de la información más relevante.' }, { fontSize: 10, color: GRAY }),
    divider(252, HAIRLINE, 1),

    // ── General info (two columns: label | value) ──
    sectionLabel('Información general', X, 266, W, pc),
    ...fieldColumn(leftX, 290, colW, [
      ['Nombre', '—'],
      ['Apellido', '—'],
      ['Documento', '—'],
      ['Fecha de nacimiento', '—'],
      ['Estado', '—'],
    ], rowH),
    ...fieldColumn(rightX, 290, colW, [
      ['Ubicación', '—'],
      ['Proveedor', '—'],
      ['Correo', '—'],
      ['Teléfono', '—'],
      ['Registrado', '—'],
    ], rowH),
    divider(476, HAIRLINE, 1),

    // ── Additional details (two columns) ──
    sectionLabel('Detalle adicional', X, 490, W, pc),
    ...fieldColumn(leftX, 514, colW, [
      ['Categoría', '—'],
      ['Referencia', '—'],
      ['Responsable', '—'],
    ], rowH),
    ...fieldColumn(rightX, 514, colW, [
      ['Última actualización', '—'],
      ['Origen', '—'],
      ['Prioridad', '—'],
    ], rowH),

    // ── Notes card ──
    sectionLabel('Observaciones', X, 632, W, pc),
    el('shape', X, 650, W, 134, { shape: 'rectangle' }, { backgroundColor: lighten(pc, 0.95), borderWidth: 1, borderColor: lighten(pc, 0.82), borderRadius: 8 }),
    el('text', X + 14, 664, W - 28, 104, { content: 'Notas y observaciones del registro…' }, { fontSize: 10, color: GRAY }),
  ];
  return out;
}

function buildOfficeProfile(ctx: LayoutContext): CanvasElement[] {
  const pc = ctx.primaryColor;
  const accents = [pc, '#0891b2', '#059669', '#d97706'];
  const colGap = 30;
  const colW = (W - colGap) / 2;
  const leftX = X;
  const rightX = X + colGap + colW;
  const rowH = 34;

  const out: CanvasElement[] = [
    // ── Banner header (full color) + logo ──
    el('shape', 0, 0, PAGE_W, 96, { shape: 'rectangle' }, { backgroundColor: pc }),
    el('text', X, 28, W - 96, 26, { content: ctx.title }, { fontSize: 22, fontWeight: 'bold', color: '#ffffff' }),
    el('text', X, 60, W - 96, 14, { content: 'Información de la oficina' }, { fontSize: 11, color: lighten(pc, 0.8) }),
    el('shape', X + W - 72, 12, 72, 72, { shape: 'rectangle' }, { backgroundColor: '#ffffff', borderRadius: 12 }),
    el('image', X + W - 64, 20, 56, 56, { src: '', fit: 'contain' }, {}),
  ];

  // ── KPI stats row ──
  const gap = 11;
  const cw = (W - gap * 3) / 4;
  const kpis: Array<[string, number]> = [['Personal', 48], ['Departamentos', 6], ['Beneficiarios', 1240], ['Activos', 312]];
  kpis.forEach(([label, value], i) => {
    out.push(...kpiCard(X + i * (cw + gap), 116, cw, 72, accents[i % 4] ?? pc, label, value));
  });

  // ── Contact info (two columns) ──
  out.push(sectionLabel('Datos de contacto', X, 208, W, pc));
  out.push(...fieldColumn(leftX, 232, colW, [
    ['Dirección', '—'],
    ['Teléfono', '—'],
    ['Correo', '—'],
    ['Horario', '—'],
  ], rowH));
  out.push(...fieldColumn(rightX, 232, colW, [
    ['Responsable', '—'],
    ['Código', '—'],
    ['Tipo', '—'],
    ['Estado', '—'],
  ], rowH));
  out.push(divider(380, HAIRLINE, 1));

  // ── Location card (map placeholder) ──
  out.push(sectionLabel('Ubicación', X, 394, W, pc));
  out.push(el('shape', X, 412, W, 150, { shape: 'rectangle' }, { backgroundColor: lighten(pc, 0.93), borderWidth: 1, borderColor: lighten(pc, 0.8), borderRadius: 8 }));
  out.push(el('image', X, 412, W, 150, { src: '', fit: 'cover' }, {}));

  // ── Departments table ──
  out.push(...tableCard(X, 580, W, 204, pc, 'Departamentos', ['Departamento', 'Responsable', 'Personal', 'Estado'], { striped: true }));

  return out;
}

// ── Dashboard layouts ────────────────────────────────────────────────────────────

const KPI4 = ['#2563eb', '#0891b2', '#059669', '#d97706'];

function buildExecutiveDashboard(ctx: LayoutContext): CanvasElement[] {
  const pc = ctx.primaryColor;
  const out: CanvasElement[] = [title(ctx.title), subtitle('Resumen ejecutivo del período', 72), divider(92, pc)];
  // 4 KPI cards
  const gap = 11;
  const cw = (W - gap * 3) / 4;
  const kpis: Array<[string, number, { prefix?: string; suffix?: string; decimals?: number }]> = [
    ['Ingresos', 128400, { prefix: '$' }],
    ['Pedidos', 1342, {}],
    ['Clientes', 869, {}],
    ['Conversión', 4.8, { suffix: '%', decimals: 1 }],
  ];
  kpis.forEach(([label, value, o], i) => {
    out.push(...kpiCard(X + i * (cw + gap), 104, cw, 72, KPI4[i % 4] ?? pc, label, value, o));
  });
  // Main chart (left) + side table (right)
  out.push(...chartCard(X, 192, 300, 214, 'Tendencia de ingresos', 'bar', pc));
  out.push(...tableCard(352, 192, W - 312, 214, pc, '', ['Categoría', 'Total'], { striped: true }));
  // Bottom summary table
  out.push(...tableCard(X, 426, W, 360, pc, 'Detalle del período', ['Fecha', 'Concepto', 'Cantidad', 'Monto'], { striped: true, showTotals: true }));
  return out;
}

function buildSalesAnalysis(ctx: LayoutContext): CanvasElement[] {
  const pc = ctx.primaryColor;
  const out: CanvasElement[] = [title(ctx.title), subtitle('Análisis de ventas', 72), divider(92, pc)];
  const gap = 12;
  const cw = (W - gap * 2) / 3;
  const kpis: Array<[string, number, { prefix?: string; suffix?: string; decimals?: number }]> = [
    ['Ventas totales', 98230, { prefix: '$' }],
    ['Ticket promedio', 73, { prefix: '$' }],
    ['Crecimiento', 12.4, { suffix: '%', decimals: 1 }],
  ];
  kpis.forEach(([label, value, o], i) => {
    out.push(...kpiCard(X + i * (cw + gap), 104, cw, 74, KPI4[i % 4] ?? pc, label, value, o));
  });
  out.push(...chartCard(X, 194, W, 244, 'Ventas por mes', 'bar', pc));
  out.push(...tableCard(X, 454, W, 332, pc, 'Top productos', ['Producto', 'Unidades', 'Ingresos'], { striped: true, showTotals: true }));
  return out;
}

function buildRevenueOverview(ctx: LayoutContext): CanvasElement[] {
  const pc = ctx.primaryColor;
  const out: CanvasElement[] = [title(ctx.title), subtitle('Visión general de ingresos', 72), divider(92, pc)];
  const gap = 12;
  const cw = (W - gap) / 2;
  out.push(...kpiCard(X, 104, cw, 80, pc, 'Ingresos del período', 214500, { prefix: '$' }));
  out.push(...kpiCard(X + cw + gap, 104, cw, 80, '#059669', 'Margen neto', 38.6, { suffix: '%', decimals: 1 }));
  out.push(...chartCard(X, 200, cw, 224, 'Evolución mensual', 'line', pc));
  out.push(...chartCard(X + cw + gap, 200, cw, 224, 'Distribución', 'pie', pc));
  out.push(...tableCard(X, 440, W, 346, pc, 'Resumen por línea', ['Línea', 'Ingresos', 'Participación'], { striped: true, showTotals: true }));
  return out;
}

/** Grouped report (#8) + cross-tab pivot (#11). Uses the bound datasource's REAL
 *  columns (never phantom ones): the table is grouped by the first dimension with
 *  subtotals, and the pivot crosses two dimensions over a numeric measure. With no
 *  datasource it lays out empty table + pivot blocks (the user binds + configures). */
function buildGroupedReport(ctx: LayoutContext): CanvasElement[] {
  const pc = ctx.primaryColor;
  const fields = ctx.fields ?? [];
  const isNumeric = (f: PresetField) => f.type === 'number' || f.type === 'currency';
  const columns = fields.map((f) => ({
    id: crypto.randomUUID(),
    field: f.field,
    header: f.header,
    visible: true,
    ...(isNumeric(f) ? { format: 'number' } : {}),
  }));
  const dims = fields.filter((f) => !isNumeric(f));
  const measures = fields.filter(isNumeric);
  const groupBy = dims[0]?.field;
  const rowField = dims[0]?.field ?? fields[0]?.field;
  const colField = dims[1]?.field ?? fields.find((f) => f.field !== rowField)?.field;
  const valueField = measures[0]?.field ?? fields.find((f) => f.field !== rowField && f.field !== colField)?.field;

  const tableProps: Record<string, unknown> = { columns, showTotals: measures.length > 0, striped: true, showHeader: true };
  if (groupBy) { tableProps.groupBy = groupBy; tableProps.subtotals = true; }
  const pivotProps: Record<string, unknown> = { agg: 'sum', rowTotals: true, colTotals: true };
  if (rowField) pivotProps.rowField = rowField;
  if (colField) pivotProps.colField = colField;
  if (valueField) pivotProps.valueField = valueField;

  return [
    title(ctx.title),
    subtitle('Detalle agrupado con subtotales y resumen cruzado', 72),
    divider(92, pc),
    sectionLabel('Detalle agrupado', X, 108, W, pc),
    el('table', X, 126, W, 300, tableProps, { fontSize: 10 }),
    sectionLabel('Resumen cruzado (tabla pivote)', X, 446, W, pc),
    el('pivot', X, 464, W, 300, pivotProps, { fontSize: 10 }),
  ];
}

// ── Inventory / Catalog layouts ───────────────────────────────────────────────────

function buildInventorySummary(ctx: LayoutContext): CanvasElement[] {
  const pc = ctx.primaryColor;
  const out: CanvasElement[] = [title(ctx.title), subtitle('Resumen de inventario', 72), divider(92, pc)];
  const gap = 12;
  const cw = (W - gap * 2) / 3;
  out.push(...kpiCard(X, 104, cw, 68, pc, 'SKUs', 1280, {}));
  out.push(...kpiCard(X + cw + gap, 104, cw, 68, '#0891b2', 'Stock total', 45230, {}));
  out.push(...kpiCard(X + (cw + gap) * 2, 104, cw, 68, '#d97706', 'Bajo mínimo', 37, {}));
  out.push(...tableCard(X, 188, W, 598, pc, 'Productos', ['SKU', 'Nombre', 'Stock', 'Ubicación', 'Estado'], { striped: true }));
  return out;
}

function buildAssetRegister(ctx: LayoutContext): CanvasElement[] {
  const pc = ctx.primaryColor;
  const bodyX = X + 16;
  const bodyW = W - 16;
  return [
    // Accent sidebar
    el('shape', X, 44, 5, 742, { shape: 'rectangle' }, { backgroundColor: pc, borderRadius: 4 }),
    el('text', bodyX, 44, bodyW - 120, 26, { content: ctx.title }, { fontSize: 20, fontWeight: 'bold', color: DARK }),
    el('text', bodyX, 72, bodyW - 120, 14, { content: 'Registro de activos' }, { fontSize: 10, color: GRAY }),
    el('shape', bodyX, 94, bodyW, 1, { shape: 'rectangle' }, { backgroundColor: HAIRLINE }),
    ...tableCard(bodyX, 110, bodyW, 676, pc, '', ['Código', 'Activo', 'Categoría', 'Valor', 'Estado'], { striped: true, showTotals: true }),
  ];
}

function buildProductCatalog(ctx: LayoutContext): CanvasElement[] {
  const pc = ctx.primaryColor;
  const out: CanvasElement[] = [title(ctx.title), subtitle('Catálogo de productos', 72), divider(92, pc)];
  // Two stacked product cards: image (left) + spec table (right).
  const card = (y: number, name: string): CanvasElement[] => {
    const h = 200;
    const imgW = 150;
    return [
      el('shape', X, y, W, h, { shape: 'rectangle' }, { backgroundColor: CARD_BG, borderWidth: 1, borderColor: HAIRLINE, borderRadius: 8 }),
      el('shape', X + 14, y + 14, imgW, h - 28, { shape: 'rectangle' }, { backgroundColor: lighten(pc, 0.9), borderRadius: 6 }),
      el('image', X + 14, y + 14, imgW, h - 28, { src: '', fit: 'contain' }, {}),
      el('text', X + imgW + 30, y + 18, W - imgW - 60, 18, { content: name }, { fontSize: 14, fontWeight: 'bold', color: DARK }),
      el('text', X + imgW + 30, y + 40, W - imgW - 60, 12, { content: 'Descripción breve del producto' }, { fontSize: 9, color: FAINT }),
      ...tableCard(X + imgW + 30, y + 60, W - imgW - 60, h - 78, pc, '', ['Atributo', 'Valor'], { striped: false }),
    ];
  };
  out.push(...card(112, 'Nombre del producto'));
  out.push(...card(332, 'Nombre del producto'));
  return out;
}

// ── Registry ──────────────────────────────────────────────────────────────────────

export interface LayoutPreset {
  id: string;
  category: LayoutCategory;
  labelKey: string;
  descKey: string;
  build: (ctx: LayoutContext) => CanvasElement[];
}

export const LAYOUT_PRESETS: ReadonlyArray<LayoutPreset> = [
  { id: 'detail-record', category: 'profile', labelKey: 'detailRecord', descKey: 'detailRecordDesc', build: buildDetailRecord },
  { id: 'office-profile', category: 'profile', labelKey: 'officeProfile', descKey: 'officeProfileDesc', build: buildOfficeProfile },
  { id: 'executive-dashboard', category: 'dashboard', labelKey: 'execDashboard', descKey: 'execDashboardDesc', build: buildExecutiveDashboard },
  { id: 'sales-analysis', category: 'dashboard', labelKey: 'salesAnalysis', descKey: 'salesAnalysisDesc', build: buildSalesAnalysis },
  { id: 'revenue-overview', category: 'dashboard', labelKey: 'revenueOverview', descKey: 'revenueOverviewDesc', build: buildRevenueOverview },
  { id: 'grouped-report', category: 'dashboard', labelKey: 'groupedReport', descKey: 'groupedReportDesc', build: buildGroupedReport },
  { id: 'inventory-summary', category: 'inventory', labelKey: 'inventorySummary', descKey: 'inventorySummaryDesc', build: buildInventorySummary },
  { id: 'asset-register', category: 'inventory', labelKey: 'assetRegister', descKey: 'assetRegisterDesc', build: buildAssetRegister },
  { id: 'product-catalog', category: 'inventory', labelKey: 'productCatalog', descKey: 'productCatalogDesc', build: buildProductCatalog },
];

export const LAYOUT_CATEGORIES: ReadonlyArray<{ id: LayoutCategory; labelKey: string }> = [
  { id: 'profile', labelKey: 'catProfile' },
  { id: 'dashboard', labelKey: 'catDashboard' },
  { id: 'inventory', labelKey: 'catInventory' },
];
