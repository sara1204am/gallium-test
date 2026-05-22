// Report Designer — server-side HTML renderer (RD-3).
//
// Converts a `ReportCanvas` + pre-fetched query-result rows into a
// self-contained HTML string suitable for:
//   • the live preview route  (GET /api/reports/definitions/[id]/preview)
//   • the PDF worker job      (report-render-definition queue, Puppeteer)
//
// The same function feeds both paths so preview and PDF never drift (§8).
//
// Band rendering:
//   title       — once, at the top
//   pageHeader  — once (Puppeteer @page rules handle multi-page repetition)
//   detail      — repeated once per row of `band.repeatsOver` data source
//   summary     — once, after the last detail row
//   pageFooter  — once (Puppeteer footer)
//
// Element rendering is intentionally basic HTML — chart elements emit a
// client-side Chart.js snippet that Puppeteer executes before printing.
//
// Security: all user-generated strings are HTML-escaped. No `eval`.

import type { PrismaClient } from '@prisma/client';
import {
  type Band,
  type ReportCanvas,
  type ReportElement,
  type DataSource,
  isColumnBinding,
  reportCanvasSchema,
} from '@ga10/shared';
import {
  type DataSourceRows,
  type EvalContext,
  resolveVariables,
} from '@ga10/shared/report-canvas/expression';
import { runQuery } from './runner';
import { findDefinitionById } from '../repositories/report-definition.repository';

// ─── Public types ─────────────────────────────────────────────────────────────

export interface RenderOptions {
  /**
   * When true the renderer wraps the output in a minimal `<html>` + CSS shell.
   * Set to true for both preview and PDF — both consume complete documents.
   */
  standalone?: boolean;
  /**
   * Id of the report definition being rendered. Seeds the cycle guard for
   * subreport inline rendering — a subreport referencing this id (directly or
   * transitively) is skipped instead of recursing forever.
   */
  definitionId?: string;
  /**
   * Optional parameter overrides for dynamic custom-query reports.
   */
  params?: Record<string, string>;
}

// ─── HTML utilities ───────────────────────────────────────────────────────────

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function styleAttr(el: ReportElement): string {
  const s = el.style;
  if (!s) return '';
  const parts: string[] = [
    `position:absolute`,
    `left:${el.x}px`,
    `top:${el.y}px`,
    `width:${el.w}px`,
    `height:${el.h}px`,
  ];
  if (s.fontSize)         parts.push(`font-size:${s.fontSize}px`);
  if (s.fontWeight)       parts.push(`font-weight:${s.fontWeight}`);
  if (s.fontStyle)        parts.push(`font-style:${s.fontStyle}`);
  if (s.color)            parts.push(`color:${esc(s.color)}`);
  if (s.backgroundColor)  parts.push(`background-color:${esc(s.backgroundColor)}`);
  if (s.textAlign)        parts.push(`text-align:${s.textAlign}`);
  if (s.borderWidth)      parts.push(`border:${s.borderWidth}px solid ${esc(s.borderColor ?? '#000')}`);
  if (s.borderRadius)     parts.push(`border-radius:${s.borderRadius}px`);
  if (s.padding)          parts.push(`padding:${s.padding}px`);
  return parts.join(';');
}

function positionAttr(el: ReportElement): string {
  if (el.style) return styleAttr(el);
  return `position:absolute;left:${el.x}px;top:${el.y}px;width:${el.w}px;height:${el.h}px`;
}

function formatValue(value: unknown, format?: string): string {
  if (value === null || value === undefined) return '';
  if (format === 'currency') {
    const n = Number(value);
    return Number.isFinite(n) ? n.toLocaleString('en-US', { style: 'currency', currency: 'USD' }) : String(value);
  }
  if (format === 'date') {
    const d = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString();
  }
  return String(value);
}

// ─── Element renderers ────────────────────────────────────────────────────────

function renderLabel(el: Extract<ReportElement, { type: 'label' | 'text' }>, ctx: EvalContext): string {
  if (ctx.currentRow) {
    // Walk the template: escape literal text segments and bound column values
    // separately so each is escaped exactly once (no double-escaping).
    const row = ctx.currentRow;
    let interpolated = '';
    let lastIndex = 0;
    for (const match of el.text.matchAll(/\{\{(\w+)\}\}/g)) {
      const idx = match.index ?? 0;
      interpolated += esc(el.text.slice(lastIndex, idx));
      interpolated += esc(row[match[1] ?? ''] ?? '');
      lastIndex = idx + (match[0] ?? '').length;
    }
    interpolated += esc(el.text.slice(lastIndex));
    return `<div style="${positionAttr(el)}">${interpolated}</div>`;
  }
  return `<div style="${positionAttr(el)}">${esc(el.text)}</div>`;
}

function renderField(el: Extract<ReportElement, { type: 'field' }>, ctx: EvalContext): string {
  let value: unknown;
  if (isColumnBinding(el.binding)) {
    if (ctx.currentRow) {
      value = ctx.currentRow[el.binding.column];
    } else {
      const rows = ctx.dataSources[el.binding.dataSourceId] ?? [];
      value = rows[0]?.[el.binding.column];
    }
  } else {
    value = ctx.variables[el.binding.variable];
  }
  return `<div style="${positionAttr(el)}">${esc(formatValue(value, el.format))}</div>`;
}

function renderTable(el: Extract<ReportElement, { type: 'table' }>, ctx: EvalContext): string {
  const rows = ctx.dataSources[el.dataSourceId] ?? [];
  const headerCells = el.columns
    .map((c) => `<th style="text-align:${c.align ?? 'left'};${c.width ? `width:${c.width}px` : ''}">${esc(c.header)}</th>`)
    .join('');
  const bodyRows = rows
    .map(
      (r) =>
        `<tr>${el.columns.map((c) => `<td style="text-align:${c.align ?? 'left'}">${esc(r[c.column] ?? '')}</td>`).join('')}</tr>`,
    )
    .join('');
  return `<div style="${positionAttr(el)};overflow:auto"><table style="border-collapse:collapse;width:100%"><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>`;
}

function renderKpi(el: Extract<ReportElement, { type: 'kpi' }>, ctx: EvalContext): string {
  let value: unknown;
  if (isColumnBinding(el.binding)) {
    const rows = ctx.dataSources[el.binding.dataSourceId] ?? [];
    value = rows[0]?.[el.binding.column];
  } else {
    value = ctx.variables[el.binding.variable];
  }
  return `<div style="${positionAttr(el)};display:flex;flex-direction:column;align-items:center;justify-content:center">
  <div style="font-size:2em;font-weight:bold">${esc(formatValue(value, el.format))}</div>
  <div style="font-size:0.85em;color:#6b7280">${esc(el.label)}</div>
</div>`;
}

function renderImage(el: Extract<ReportElement, { type: 'image' }>, ctx: EvalContext): string {
  let src = '';
  if (el.binding && isColumnBinding(el.binding)) {
    const rows = ctx.dataSources[el.binding.dataSourceId] ?? [];
    src = String(rows[0]?.[el.binding.column] ?? '');
  } else if (el.assetKey) {
    // MinIO URL construction is environment-specific — leave as object key;
    // the PDF job or preview route may pre-sign it before rendering.
    src = esc(el.assetKey);
  }
  const fit = el.fit ?? 'contain';
  return `<div style="${positionAttr(el)}"><img src="${esc(src)}" alt="${esc(el.alt ?? '')}" style="width:100%;height:100%;object-fit:${fit}" /></div>`;
}

function renderShape(el: Extract<ReportElement, { type: 'shape' }>): string {
  let inner = '';
  if (el.shape === 'rectangle') {
    inner = `<div style="width:100%;height:100%;${el.style?.backgroundColor ? `background-color:${esc(el.style.backgroundColor)}` : ''}"></div>`;
  } else if (el.shape === 'ellipse') {
    inner = `<div style="width:100%;height:100%;border-radius:50%;${el.style?.backgroundColor ? `background-color:${esc(el.style.backgroundColor)}` : ''}"></div>`;
  } else if (el.shape === 'line') {
    inner = `<hr style="margin:0;border-top:${el.style?.borderWidth ?? 1}px solid ${esc(el.style?.borderColor ?? '#000')}" />`;
  }
  return `<div style="${positionAttr(el)}">${inner}</div>`;
}

function renderChart(el: Extract<ReportElement, { type: 'chart' }>, ctx: EvalContext): string {
  const rows = ctx.dataSources[el.dataSourceId] ?? [];
  const labels = rows.map((r) => esc(String(r[el.categoryColumn] ?? '')));
  const datasets = el.valueColumns.map((col) => ({
    label: col,
    data: rows.map((r) => Number(r[col] ?? 0)),
  }));

  const canvasId = `chart-${el.id.replace(/-/g, '')}`;
  const chartType = el.chartType === 'donut' ? 'doughnut' : el.chartType === 'area' ? 'line' : el.chartType;

  // Chart.js config — rendered client-side in Puppeteer so charts appear in PDF
  const config = JSON.stringify({
    type: chartType,
    data: { labels, datasets },
    options: { responsive: false, plugins: { title: { display: !!el.title, text: el.title } } },
  });

  return `<div style="${positionAttr(el)}">
  <canvas id="${canvasId}" width="${el.w}" height="${el.h}"></canvas>
  <script>
    (function(){
      var ctx=document.getElementById('${canvasId}').getContext('2d');
      new Chart(ctx,${config});
    })();
  </script>
</div>`;
}

function renderPageBreak(el: Extract<ReportElement, { type: 'pageBreak' }>): string {
  return `<div style="page-break-after:always;${positionAttr(el)}"></div>`;
}

function renderElement(el: ReportElement, ctx: EvalContext): string {
  switch (el.type) {
    case 'label':
    case 'text':
      return renderLabel(el, ctx);
    case 'field':
      return renderField(el, ctx);
    case 'table':
      return renderTable(el, ctx);
    case 'kpi':
      return renderKpi(el, ctx);
    case 'image':
      return renderImage(el, ctx);
    case 'shape':
      return renderShape(el);
    case 'chart':
      return renderChart(el, ctx);
    case 'subreport':
      // Resolved in an async post-pass (`resolveSubreports`) — inline rendering
      // needs a DB lookup the synchronous element walk cannot perform.
      return `<!--ga10-subreport:${esc(el.reportDefinitionId)}-->`;
    case 'pageBreak':
      return renderPageBreak(el);
    default: {
      const _exhaustive: never = el;
      return '';
    }
  }
}

// ─── Band renderer ────────────────────────────────────────────────────────────

function renderBand(band: Band, ctx: EvalContext): string {
  if (band.kind === 'detail' && band.repeatsOver) {
    const rows = ctx.dataSources[band.repeatsOver] ?? [];
    const rowsHtml = rows.map((row, idx) => {
      const rowCtx: EvalContext = { ...ctx, currentRow: row };
      const elements = band.elements.map((el) => renderElement(el, rowCtx)).join('');
      return `<div class="band band-detail band-row-${idx}" style="position:relative;width:100%;height:${band.height}px;overflow:hidden">${elements}</div>`;
    });
    return rowsHtml.join('\n');
  }

  const rowCtx: EvalContext = { ...ctx, currentRow: undefined };
  const elements = band.elements.map((el) => renderElement(el, rowCtx)).join('');
  return `<div class="band band-${band.kind}" style="position:relative;width:100%;height:${band.height}px;overflow:hidden">${elements}</div>`;
}

// ─── Page CSS ─────────────────────────────────────────────────────────────────

const PAGE_SIZE_CSS: Record<string, string> = {
  A4: '210mm 297mm',
  A3: '297mm 420mm',
  A5: '148mm 210mm',
  Letter: '8.5in 11in',
  Legal: '8.5in 14in',
};

function pageStyle(canvas: ReportCanvas): string {
  const size = canvas.page.orientation === 'landscape'
    ? PAGE_SIZE_CSS[canvas.page.size]?.split(' ').reverse().join(' ')
    : PAGE_SIZE_CSS[canvas.page.size];
  const { top, right, bottom, left } = canvas.page.margins;
  return `@page{size:${size ?? '210mm 297mm'};margin:${top}px ${right}px ${bottom}px ${left}px}`;
}

// ─── Fetch data sources ───────────────────────────────────────────────────────

async function fetchDataSources(
  prisma: PrismaClient,
  dataSources: DataSource[],
  paramsOverride?: Record<string, string>,
): Promise<DataSourceRows> {
  const result: DataSourceRows = {};
  await Promise.all(
    dataSources.map(async (ds) => {
      const raw = await runQuery(prisma, ds.queryKey, (ds.params as Record<string, unknown>) ?? {}, paramsOverride);
      const data = raw as { rows?: Record<string, unknown>[] };
      result[ds.id] = Array.isArray(data.rows) ? data.rows : [];
    }),
  );
  return result;
}

// ─── Subreport inline rendering (SD-5) ───────────────────────────────────────

/** Internal render state — threads the cycle guard + depth through subreports. */
interface RenderState {
  standalone: boolean;
  /** Definition ids already on the render stack — a repeat is a cycle. */
  visited: Set<string>;
  /** Nesting depth. Subreports render one level deep only (depth 0 → 1). */
  depth: number;
  /** Optional parameter overrides for dynamic custom-query reports. */
  params?: Record<string, string>;
}

const SUBREPORT_TOKEN = /<!--ga10-subreport:([^>]*?)-->/g;
const MAX_SUBREPORT_DEPTH = 1;

/**
 * Placeholder for a subreport that was not inlined. Keeps a `subreport:<id>`
 * marker so the omission stays visible (and greppable) in preview + PDF output.
 */
function subreportNotice(id: string, reason: string): string {
  return `<div class="subreport subreport-skipped"><!-- subreport:${esc(id)} --><em>Subreport not rendered — ${esc(reason)}.</em></div>`;
}

/**
 * Replace `<!--ga10-subreport:ID-->` tokens with the referenced report rendered
 * inline. One level deep, with a cycle guard — see REPORT_DESIGNER_DESIGN SD-5.
 */
async function resolveSubreports(
  prisma: PrismaClient,
  html: string,
  state: RenderState,
): Promise<string> {
  const ids = [...new Set([...html.matchAll(SUBREPORT_TOKEN)].map((m) => m[1] ?? ''))];
  if (ids.length === 0) return html;

  const rendered = new Map<string, string>();
  for (const id of ids) {
    rendered.set(id, await renderSubreport(prisma, id, state));
  }
  return html.replace(SUBREPORT_TOKEN, (_full, id: string) => rendered.get(id) ?? '');
}

async function renderSubreport(
  prisma: PrismaClient,
  childId: string,
  state: RenderState,
): Promise<string> {
  // One level deep only — a subreport nested inside a subreport is skipped.
  if (state.depth >= MAX_SUBREPORT_DEPTH) {
    return subreportNotice(childId, 'nested beyond one level');
  }
  // Cycle guard — never re-render a definition already on the render stack.
  if (state.visited.has(childId)) {
    return subreportNotice(childId, 'cyclic reference');
  }
  const def = await findDefinitionById(prisma, childId);
  if (!def) {
    return subreportNotice(childId, 'definition missing');
  }
  const childHtml = await renderCanvasInternal(prisma, def.canvas, {
    standalone: false,
    visited: new Set([...state.visited, childId]),
    depth: state.depth + 1,
  });
  return `<div class="subreport" data-subreport="${esc(childId)}">${childHtml}</div>`;
}

// ─── Public API ──────────────────────────────────────────────────────────────

async function renderCanvasInternal(
  prisma: PrismaClient,
  rawCanvas: unknown,
  state: RenderState,
): Promise<string> {
  // Validate the stored canvas — guards against malformed DB rows.
  const canvas = reportCanvasSchema.parse(rawCanvas);

  // Fetch all data sources in parallel.
  const dataSources = await fetchDataSources(prisma, canvas.dataSources, state.params);

  // Resolve variables in declaration order.
  const variables = resolveVariables(canvas.variables, dataSources);

  const evalCtx: EvalContext = { dataSources, variables };

  // Render bands in canonical order.
  const bandOrder: Array<Band['kind']> = ['title', 'pageHeader', 'detail', 'summary', 'pageFooter'];
  const sortedBands = [...canvas.bands].sort(
    (a, b) => bandOrder.indexOf(a.kind) - bandOrder.indexOf(b.kind),
  );

  const rawBandsHtml = sortedBands.map((band) => renderBand(band, evalCtx)).join('\n');
  // Resolve subreport placeholders into inline HTML (one level deep).
  const bandsHtml = await resolveSubreports(prisma, rawBandsHtml, state);

  if (!state.standalone) {
    return bandsHtml;
  }

  // Charts may originate from this canvas or from an inlined subreport — load
  // the Chart.js runtime if either contributes a chart canvas.
  const hasCharts =
    canvas.bands.some((b) => b.elements.some((e) => e.type === 'chart')) ||
    bandsHtml.includes('<canvas id="chart-');
  const chartScript = hasCharts
    ? `<script src="https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js"></script>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
${pageStyle(canvas)}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:sans-serif;font-size:14px;color:#111}
.band{overflow:hidden}
table{border-collapse:collapse;width:100%}
th,td{border:1px solid #d1d5db;padding:4px 8px}
th{background:#f3f4f6;font-weight:600}
</style>
${chartScript}
</head>
<body>
${bandsHtml}
</body>
</html>`;
}

/**
 * Render a `ReportCanvas` to HTML.
 *
 * Fetches all data sources via the `runner.ts` whitelist, evaluates variables,
 * inlines `subreport` elements one level deep (cycle-guarded), and produces a
 * complete HTML document (when `options.standalone` is true, the default for
 * both preview and PDF).
 *
 * The same output feeds the live preview route **and** the PDF Puppeteer job —
 * single source of truth, no drift (REPORT_DESIGNER_DESIGN §8).
 */
export async function renderCanvas(
  prisma: PrismaClient,
  rawCanvas: unknown,
  options: RenderOptions = { standalone: true },
): Promise<string> {
  return renderCanvasInternal(prisma, rawCanvas, {
    standalone: options.standalone ?? true,
    visited: new Set(options.definitionId ? [options.definitionId] : []),
    depth: 0,
    params: options.params,
  });
}
