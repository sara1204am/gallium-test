// Pure, framework-free HTML renderer for the backend (Puppeteer) report engine.
//
// This module is intentionally dependency-light: it imports ONLY `@ga10/shared`
// types and the `qrcode` package. It does NOT touch prisma, react, fs, or any
// app-specific code, so it is fully unit-testable here and importable by the
// BullMQ worker without crossing into apps/web.
//
// It mirrors the element coverage + binding/{{token}} resolution semantics of
// apps/web/src/server/reports/engine/frontend-engine.ts, but emits HTML/SVG that
// Puppeteer paginates into a PDF. ALL pages are rendered (each wrapped in a
// .report-page block with a stable `data-page-<index>` attribute); a CSS page
// break separates them so the backend engine — which is selected precisely for
// long, multi-page reports — no longer drops everything after page 0.

import QRCode from 'qrcode';
import type { CanvasElement, CanvasPage, CanvasState, CanvasZone } from '../types/reports';
import {
  resolvePath,
  interpolateTokens,
  evaluateConditional,
  formatPageNumber,
  computeBarcodeGeometry,
  fitTextFontSize,
  formatNumberValue,
  resolveCellColor,
  resolveConditionalColors,
  resolveCellDecoration,
  computeColumnDomain,
} from './render-utils';
import type { ColorRule, ConditionalFormat, ColumnDomain } from './render-utils';
import { cellValueFor } from './calc-eval';
import { paginateCanvasTables, tableRowSlice } from './table-pagination';
import { buildTableRowModel, aggregateRows } from './table-row-model';
import type { AggFn } from './table-row-model';
import { buildPivotModel } from './pivot-model';

// Point sizes (pt) per page format — matches the frontend engine's page sizes.
// Single source of truth shared with the signature field-area math.
import { PAGE_SIZES_PT as PAGE_SIZES } from './canvas-elements';

const CHART_PALETTE = ['#2563eb', '#7c3aed', '#059669', '#d97706', '#dc2626', '#0891b2', '#9333ea'];

export interface RenderCanvasHtmlOptions {
  /** Diagonal watermark text stamped over every page (e.g. "PREVIEW"). */
  watermark?: string;
}

// ─── Escaping ──────────────────────────────────────────────────────────────────

/** Escape a string for safe insertion into HTML text/attribute context. */
function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ─── Binding / token resolution ─────────────────────────────────────────────────
// resolvePath / interpolateTokens / evaluateConditional / formatPageNumber /
// computeBarcodeGeometry are shared with the frontend engine via ./render-utils
// (finding C-1) so both renderers resolve tokens and conditions identically.

function firstRow(
  dsId: string | undefined,
  data: Record<string, unknown[]>,
): Record<string, unknown> {
  return (dsId ? (data[dsId]?.[0] as Record<string, unknown> | undefined) : undefined) ?? {};
}

/**
 * Resolve the displayed text for an element:
 *  - if `el.binding` is set, return the bound datasource value;
 *  - otherwise interpolate `{{token}}` placeholders inside props.text/content
 *    using the element's datasource's first row.
 */
function resolveText(el: CanvasElement, data: Record<string, unknown[]>): string {
  const dsId = el.props['datasourceId'] as string | undefined;
  const source = firstRow(dsId, data);

  // A bound element ALWAYS shows the data: the resolved value, or empty when it's
  // missing. It must NOT fall back to the literal `content` (which is often a
  // leftover default like "Texto nuevo") — data always wins over placeholder text.
  if (el.binding) {
    const val = resolvePath(el.binding, source);
    return val != null ? String(val) : '';
  }

  const raw = String(el.props['text'] ?? el.props['content'] ?? '');
  return interpolateTokens(raw, source);
}

// ─── Element CSS ────────────────────────────────────────────────────────────────

function elementCss(el: CanvasElement): string {
  const s = el.style ?? {};
  return [
    'position:absolute',
    `left:${el.x}px`,
    `top:${el.y}px`,
    `width:${el.w}px`,
    `height:${el.h}px`,
    s.fontSize != null ? `font-size:${s.fontSize}px` : 'font-size:12px',
    s.fontWeight === 'bold' ? 'font-weight:bold' : '',
    s.fontStyle === 'italic' ? 'font-style:italic' : '',
    s.color ? `color:${escapeHtml(s.color)}` : '',
    s.backgroundColor ? `background-color:${escapeHtml(s.backgroundColor)}` : '',
    s.textAlign ? `text-align:${escapeHtml(s.textAlign)}` : '',
    s.borderWidth != null && s.borderWidth > 0
      ? `border:${s.borderWidth}px solid ${escapeHtml(s.borderColor ?? '#000000')}`
      : '',
    s.borderRadius != null ? `border-radius:${s.borderRadius}px` : '',
    s.padding != null ? `padding:${s.padding}px` : '',
    'overflow:hidden',
  ]
    .filter(Boolean)
    .join(';');
}

// ─── Charts (SVG) ────────────────────────────────────────────────────────────────

function renderChartSvg(el: CanvasElement, data: Record<string, unknown[]>): string {
  const dsId = el.props['datasourceId'] as string | undefined;
  const rows = ((dsId ? data[dsId] : undefined) ?? []) as Record<string, unknown>[];
  const type = String(el.props['chartType'] ?? 'bar');
  const xField = String(el.props['xField'] ?? '');
  const yField = String(el.props['yField'] ?? '');
  const color = String(el.props['baseColor'] ?? CHART_PALETTE[0]);
  const W = el.w;
  const H = el.h;
  const PAD = { top: 10, right: 10, bottom: 28, left: 36 };
  const cW = W - PAD.left - PAD.right;
  const cH = H - PAD.top - PAD.bottom;

  // Pie/doughnut can render by counting occurrences per category, so they don't
  // require a numeric yField (mirrors the designer's chart.js behaviour).
  const isPieType = type === 'pie' || type === 'doughnut';
  if (rows.length === 0 || !xField || (!isPieType && !yField)) {
    return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg"><text x="${W / 2}" y="${H / 2}" font-size="9" fill="#9ca3af" text-anchor="middle">${escapeHtml('Grafico — sin datos')}</text></svg>`;
  }

  const axis = `<line x1="${PAD.left}" y1="${PAD.top}" x2="${PAD.left}" y2="${PAD.top + cH}" stroke="#d1d5db" stroke-width="0.5"/><line x1="${PAD.left}" y1="${PAD.top + cH}" x2="${PAD.left + cW}" y2="${PAD.top + cH}" stroke="#d1d5db" stroke-width="0.5"/>`;

  const labels = rows.map((r) => String(r[xField] ?? ''));
  const nums = rows.map((r) => Number(r[yField] ?? 0));
  const maxVal = Math.max(...nums, 0.001);

  // Horizontal grid lines + Y-axis value labels (shared by bar & line). Without
  // these the cartesian charts had no readable scale on either axis.
  const yTicks = [0.25, 0.5, 0.75, 1]
    .map((f) => {
      const gy = PAD.top + cH * (1 - f);
      return `<line x1="${PAD.left}" y1="${gy}" x2="${PAD.left + cW}" y2="${gy}" stroke="#f3f4f6" stroke-width="0.5"/><text x="${PAD.left - 3}" y="${gy + 3}" font-size="6" fill="#9ca3af" text-anchor="end">${escapeHtml(String(Math.round(maxVal * f)))}</text>`;
    })
    .join('');

  // ── Pie / Doughnut ──
  if (type === 'pie' || type === 'doughnut') {
    const grouped = new Map<string, number>();
    let anyPositive = false;
    for (const r of rows) {
      const k = String(r[xField] ?? '?');
      const raw = yField ? Number(r[yField]) : NaN;
      const add = Number.isFinite(raw) ? raw : 0;
      if (add > 0) anyPositive = true;
      grouped.set(k, (grouped.get(k) ?? 0) + add);
    }
    // Fallback: no usable numeric yField (empty, non-numeric, or all-zero values)
    // → count occurrences per category so the pie still renders instead of being
    // an invisible set of zero-area slices with only the legend showing.
    if (!anyPositive) {
      grouped.clear();
      for (const r of rows) {
        const k = String(r[xField] ?? '?');
        grouped.set(k, (grouped.get(k) ?? 0) + 1);
      }
    }
    const vals = [...grouped.values()];
    const keys = [...grouped.keys()];
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    // Legend can sit BELOW the pie (default, 2 columns) or BESIDE it (right/left,
    // single column). Position comes from props.legendPosition; props.showLegend
    // toggles it off entirely (pie then uses the whole box). The pie geometry is
    // derived from the chosen layout so slices and legend never overlap — and this
    // matches what the designer's chart.js preview shows.
    const showLegend = el.props['showLegend'] !== false;
    const legendPos = String(el.props['legendPosition'] ?? 'bottom');
    const sideLegend = showLegend && (legendPos === 'right' || legendPos === 'left');
    const swatch = (lx: number, ly: number, i: number): string => {
      const fillC = CHART_PALETTE[i % CHART_PALETTE.length]!;
      const pct = Math.round((vals[i]! / total) * 100);
      const label = `${(keys[i] ?? '').slice(0, 16)} ${pct}%`;
      return `<rect x="${lx}" y="${ly}" width="7" height="7" rx="1" fill="${fillC}"/><text x="${lx + 10}" y="${ly + 6.5}" font-size="6" fill="#374151">${escapeHtml(label)}</text>`;
    };

    let cx: number;
    let cy: number;
    let R: number;
    let legend = '';
    if (sideLegend) {
      const legendW = Math.min(Math.max(60, W * 0.4), 140);
      const pieAreaW = Math.max(40, W - legendW);
      const pieX = legendPos === 'left' ? legendW : 0;
      cx = pieX + pieAreaW / 2;
      cy = H / 2;
      R = Math.min(pieAreaW, H) / 2 - 8;
      const legendX = legendPos === 'left' ? 4 : pieAreaW + 6;
      const rowH = 13;
      const startY = Math.max(6, (H - keys.length * rowH) / 2);
      legend = keys.map((_k, i) => swatch(legendX, startY + i * rowH, i)).join('');
    } else if (showLegend) {
      const legendRows = Math.ceil(keys.length / 2);
      const legendH = legendRows * 12 + 6;
      const pieH = Math.max(40, H - legendH);
      cx = W / 2;
      cy = pieH / 2;
      R = Math.min(W, pieH) / 2 - 8;
      legend = keys.map((_k, i) => swatch((i % 2) * (W / 2) + 4, pieH + 2 + Math.floor(i / 2) * 12, i)).join('');
    } else {
      cx = W / 2;
      cy = H / 2;
      R = Math.min(W, H) / 2 - 8;
    }
    const inner = type === 'doughnut' ? R * 0.5 : 0;
    let angle = -Math.PI / 2;
    const slices = vals
      .map((v, i) => {
        const sweep = (v / total) * 2 * Math.PI;
        const fill = CHART_PALETTE[i % CHART_PALETTE.length]!;
        const title = `<title>${escapeHtml(keys[i] ?? '')}</title>`;
        // A single slice covering the whole circle would be an arc that ends where
        // it starts → SVG draws nothing. Emit a real circle (ring for doughnut)
        // so a one-category pie still shows up.
        if (sweep >= 2 * Math.PI - 1e-6) {
          angle += sweep;
          if (inner > 0) {
            const ring = `M ${cx - R} ${cy} A ${R} ${R} 0 1 1 ${cx + R} ${cy} A ${R} ${R} 0 1 1 ${cx - R} ${cy} Z M ${cx - inner} ${cy} A ${inner} ${inner} 0 1 0 ${cx + inner} ${cy} A ${inner} ${inner} 0 1 0 ${cx - inner} ${cy} Z`;
            return `<path d="${ring}" fill="${fill}" fill-rule="evenodd" stroke="#fff" stroke-width="0.5">${title}</path>`;
          }
          return `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${fill}" stroke="#fff" stroke-width="0.5">${title}</circle>`;
        }
        const x1 = cx + R * Math.cos(angle);
        const y1 = cy + R * Math.sin(angle);
        const x2 = cx + R * Math.cos(angle + sweep);
        const y2 = cy + R * Math.sin(angle + sweep);
        const large = sweep > Math.PI ? 1 : 0;
        let d: string;
        if (inner > 0) {
          const xi1 = cx + inner * Math.cos(angle);
          const yi1 = cy + inner * Math.sin(angle);
          const xi2 = cx + inner * Math.cos(angle + sweep);
          const yi2 = cy + inner * Math.sin(angle + sweep);
          d = `M ${xi1} ${yi1} L ${x1} ${y1} A ${R} ${R} 0 ${large} 1 ${x2} ${y2} L ${xi2} ${yi2} A ${inner} ${inner} 0 ${large} 0 ${xi1} ${yi1} Z`;
        } else {
          d = `M ${cx} ${cy} L ${x1} ${y1} A ${R} ${R} 0 ${large} 1 ${x2} ${y2} Z`;
        }
        angle += sweep;
        return `<path d="${d}" fill="${fill}" stroke="#fff" stroke-width="0.5">${title}</path>`;
      })
      .join('');
    return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${slices}${legend}</svg>`;
  }

  // ── Line ──
  if (type === 'line') {
    const n = rows.length;
    const step = n > 1 ? cW / (n - 1) : cW;
    const pts = rows.map((_, i) => ({
      x: PAD.left + i * step,
      y: PAD.top + cH - (Math.max(0, nums[i]!) / maxVal) * cH,
    }));
    // Show every Nth X label so they don't overlap (min ~20px per label).
    const labelEvery = Math.max(1, Math.ceil(20 / step));
    const maxChars = Math.max(3, Math.floor(step / 3.5));
    const xLabels = pts
      .map((p, i) =>
        i % labelEvery === 0
          ? `<text x="${p.x}" y="${PAD.top + cH + 10}" font-size="6" fill="#6b7280" text-anchor="middle">${escapeHtml((labels[i] ?? '').slice(0, maxChars))}</text>`
          : '',
      )
      .join('');
    const areaPath = `M ${pts[0]!.x} ${PAD.top + cH} ${pts.map((p) => `L ${p.x} ${p.y}`).join(' ')} L ${pts[pts.length - 1]!.x} ${PAD.top + cH} Z`;
    const linePath = `M ${pts.map((p) => `${p.x} ${p.y}`).join(' L ')}`;
    const dots = pts.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="2.5" fill="${color}"/>`).join('');
    return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${axis}${yTicks}<path d="${areaPath}" fill="${color}" fill-opacity="0.12" stroke="none"/><path d="${linePath}" stroke="${color}" stroke-width="1.5" fill="none"/>${dots}${xLabels}</svg>`;
  }

  // ── Bar (default) ──
  const n = rows.length;
  const gap = Math.max(1, cW * 0.04);
  const barW = Math.max(2, (cW - gap * (n + 1)) / n);
  const labelEvery = Math.max(1, Math.ceil(20 / (barW + gap)));
  const maxChars = Math.max(3, Math.floor((barW + gap) / 3.5));
  const bars = rows
    .map((_, i) => {
      const v = Math.max(0, nums[i]!);
      const bH = (v / maxVal) * cH;
      const bX = PAD.left + gap + i * (barW + gap);
      const bY = PAD.top + cH - bH;
      const label =
        i % labelEvery === 0
          ? `<text x="${bX + barW / 2}" y="${PAD.top + cH + 10}" font-size="6" fill="#6b7280" text-anchor="middle">${escapeHtml((labels[i] ?? '').slice(0, maxChars))}</text>`
          : '';
      return `<rect x="${bX}" y="${bY}" width="${barW}" height="${bH}" fill="${color}" rx="1"/>${label}`;
    })
    .join('');
  return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${axis}${yTicks}${bars}</svg>`;
}

// ─── QR (synchronous SVG → data URI) ────────────────────────────────────────────

function renderQrDataUri(value: string): string {
  // QRCode.create() is synchronous and returns the bit matrix, letting us build
  // an SVG without the async toDataURL API (so renderCanvasHtml stays sync).
  const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const dataArr = qr.modules.data;
  const cell = 4; // px per module in the SVG viewbox
  const dim = size * cell;
  let rects = '';
  for (let r = 0; r < size; r++) {
    for (let col = 0; col < size; col++) {
      if (dataArr[r * size + col]) {
        rects += `<rect x="${col * cell}" y="${r * cell}" width="${cell}" height="${cell}"/>`;
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${dim}" height="${dim}" viewBox="0 0 ${dim} ${dim}"><rect width="${dim}" height="${dim}" fill="#fff"/><g fill="#000">${rects}</g></svg>`;
  const base64 = Buffer.from(svg, 'utf8').toString('base64');
  return `data:image/svg+xml;base64,${base64}`;
}

// ─── Barcode (Code 39-style SVG, good enough for non-empty visual) ──────────────

function renderBarcodeSvg(value: string, w: number, h: number): string {
  // Bar geometry is shared with the frontend engine (computeBarcodeGeometry) so
  // both renderers produce the same barcode for a given value (C-1).
  const { bars, barHeight, text } = computeBarcodeGeometry(value, h);
  const rects = bars.map((b) => `<rect x="${b.x}" y="2" width="${b.width}" height="${barHeight}" fill="#000"/>`).join('');
  return `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="${h}" fill="#fff"/>${rects}<text x="${w / 2}" y="${h - 3}" font-size="9" font-family="monospace" fill="#000" text-anchor="middle">${escapeHtml(text)}</text></svg>`;
}

// ─── Table ───────────────────────────────────────────────────────────────────────

type TableColumn = { field: string; header?: string; format?: string; visible?: boolean; expression?: string; color?: string; backgroundColor?: string; colorRules?: ColorRule[]; backgroundRules?: ColorRule[]; conditionalFormat?: ConditionalFormat };

function formatCell(raw: unknown, format?: string): string {
  if (raw == null) return '';
  if (format === 'date') {
    try {
      return new Date(String(raw)).toLocaleDateString('es-AR');
    } catch {
      return String(raw);
    }
  }
  if (format === 'number' || format === 'currency') {
    const num = Number(raw);
    if (!isNaN(num)) {
      return format === 'currency'
        ? new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'USD' }).format(num)
        : num.toLocaleString('es-AR');
    }
  }
  return String(raw);
}

function renderTable(el: CanvasElement, data: Record<string, unknown[]>): string {
  const dsId = el.props['datasourceId'] as string | undefined;
  const allRows =
    ((dsId ? data[dsId] : undefined) as Record<string, unknown>[] | undefined) ??
    (el.props['rows'] as Record<string, unknown>[] | undefined) ??
    [];

  // Honour the pagination pass: render only this slice's rows; totals print once,
  // on the last slice. Non-paginated tables render every row (isLastSlice=true).
  const { rows, isLastSlice } = tableRowSlice(el, allRows);

  // Columns can be string[] (legacy) or {field, header, format, visible}[].
  const rawCols = (el.props['columns'] as (string | TableColumn)[] | undefined) ?? [];
  const columns: TableColumn[] = rawCols
    .map((c) => (typeof c === 'string' ? { field: c } : c))
    .filter((c) => c.visible !== false);

  const showHeader = el.props['showHeader'] !== false;
  const groupBy = el.props['groupBy'] as string | undefined;
  const showTotals = Boolean(el.props['showTotals']);

  // Single-line cells (clip with ellipsis) so each row has a predictable height —
  // this keeps the pagination row-fit estimate accurate and matches the designer.
  const cellBase = 'border:0.5px solid #e5e7eb;padding:3px 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:0';

  const headerHtml = showHeader
    ? `<thead><tr>${columns
        .map(
          (c) =>
            `<th style="${cellBase};background:#f1f5f9;text-align:left;font-weight:bold">${escapeHtml(c.header ?? c.field)}</th>`,
        )
        .join('')}</tr></thead>`
    : '';

  // Numeric domains for columns using a data-bar / color-scale (computed once over
  // the WHOLE dataset so the scale is stable across paginated slices).
  const domains: Record<string, ColumnDomain | null> = {};
  for (const c of columns) {
    if (c.conditionalFormat) domains[c.field] = computeColumnDomain(allRows, c.field);
  }

  function rowHtml(row: Record<string, unknown>): string {
    return `<tr>${columns
      .map((c) => {
        const cellVal = cellValueFor(row, c.field, c.expression);
        // Visual conditional formatting: text color + background + data-bar.
        const dec = resolveCellDecoration(c, cellVal, row, domains[c.field]);
        const text = escapeHtml(formatCell(cellVal, c.format));
        const colorStyle = dec.textColor ? `;color:${escapeHtml(dec.textColor)}` : '';
        if (dec.dataBar) {
          const bar = `<div style="position:absolute;left:0;top:0;bottom:0;width:${dec.dataBar.widthPct}%;background:${escapeHtml(dec.dataBar.color)};opacity:0.3;z-index:0"></div>`;
          return `<td style="${cellBase}${colorStyle};position:relative">${bar}<span style="position:relative;z-index:1">${text}</span></td>`;
        }
        const bgStyle = dec.background ? `;background-color:${escapeHtml(dec.background)}` : '';
        return `<td style="${cellBase}${colorStyle}${bgStyle}">${text}</td>`;
      })
      .join('')}</tr>`;
  }

  // ── Shared row model (#8): group headers + data + per-group subtotals ──
  const exprByField: Record<string, string | undefined> = {};
  columns.forEach((c) => { exprByField[c.field] = c.expression; });
  const aggregations = columns
    .filter((c) => c.format === 'number' || c.format === 'currency')
    .map((c) => ({ field: c.field, fn: 'sum' as const }));
  const getVal = (r: Record<string, unknown>, f: string) => cellValueFor(r, f, exprByField[f]);
  const effectiveGroupBy = groupBy && columns.some((c) => c.field === groupBy) ? groupBy : undefined;
  const model = buildTableRowModel(rows, {
    groupBy: effectiveGroupBy,
    aggregations,
    subtotals: Boolean(el.props['subtotals']) && !!effectiveGroupBy,
    grandTotal: false,
    valueGetter: getVal,
  });

  function aggRowHtml(vals: Record<string, unknown>, kind: 'subtotal' | 'grand-total'): string {
    const label = kind === 'subtotal' ? 'Subtotal' : 'Total';
    const border = kind === 'grand-total' ? ';border-top:1px solid #cbd5e1' : '';
    const cells = columns.map((c, i) => {
      const v = vals[c.field];
      const text = v != null ? escapeHtml(formatCell(v, c.format)) : i === 0 ? label : '';
      return `<td style="${cellBase};font-weight:bold;background:#f1f5f9${border}">${text}</td>`;
    });
    return `<tr>${cells.join('')}</tr>`;
  }

  let bodyRows = '';
  for (const mr of model) {
    if (mr.kind === 'group-header') {
      bodyRows += `<tr><td colspan="${columns.length}" style="border:0.5px solid #e5e7eb;padding:3px 4px;background:#eef2ff;font-weight:bold">${escapeHtml(String(mr.groupValue ?? ''))}</td></tr>`;
    } else if (mr.kind === 'subtotal') {
      bodyRows += aggRowHtml(mr.row, 'subtotal');
    } else {
      bodyRows += rowHtml(mr.row);
    }
  }

  // Grand total sums the WHOLE dataset (not just this slice) and prints once.
  let totalsHtml = '';
  if (showTotals && isLastSlice && allRows.length > 0) {
    totalsHtml = aggRowHtml(aggregateRows(allRows, aggregations, getVal), 'grand-total');
  }

  return `<div style="${elementCss(el)}"><table style="border-collapse:collapse;width:100%;font-size:${el.style?.fontSize ?? 9}px">${headerHtml}<tbody>${bodyRows}${totalsHtml}</tbody></table></div>`;
}

// Cross-tab matrix (#11): rowField × colField, aggregated valueField, optional
// row/col totals. Shares buildPivotModel with the designer + other engines.
function renderPivot(el: CanvasElement, data: Record<string, unknown[]>): string {
  const dsId = el.props['datasourceId'] as string | undefined;
  const rows =
    ((dsId ? data[dsId] : undefined) as Record<string, unknown>[] | undefined) ??
    (el.props['rows'] as Record<string, unknown>[] | undefined) ??
    [];
  const rowField = String(el.props['rowField'] ?? '');
  const colField = String(el.props['colField'] ?? '');
  const valueField = String(el.props['valueField'] ?? '');
  if (!rowField || !colField || !valueField) return `<div style="${elementCss(el)}"></div>`;

  const agg = (el.props['agg'] as AggFn | undefined) ?? 'sum';
  const showRowTotals = el.props['rowTotals'] !== false;
  const showColTotals = el.props['colTotals'] !== false;
  const model = buildPivotModel(rows, { rowField, colField, valueField, agg, rowTotals: showRowTotals, colTotals: showColTotals });

  const fmt = (v: number | null) => (v == null ? '' : escapeHtml(formatCell(v, 'number')));
  const cellBase = 'border:0.5px solid #e5e7eb;padding:3px 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:right';
  const headBase = `${cellBase};background:#f1f5f9;font-weight:bold`;
  const totalTop = ';border-top:1px solid #cbd5e1';

  const header = `<thead><tr><th style="${headBase};text-align:left">${escapeHtml(rowField)}</th>${model.colKeys
    .map((ck) => `<th style="${headBase}">${escapeHtml(ck)}</th>`)
    .join('')}${showRowTotals ? `<th style="${headBase}">Total</th>` : ''}</tr></thead>`;

  const bodyRows = model.rowKeys
    .map((rk, ri) => {
      const cells = model.cells[ri]!.map((v) => `<td style="${cellBase}">${fmt(v)}</td>`).join('');
      const rt = showRowTotals && model.rowTotals ? `<td style="${cellBase};font-weight:bold">${fmt(model.rowTotals[ri]!)}</td>` : '';
      return `<tr><td style="${cellBase};text-align:left;font-weight:bold;background:#f9fafb">${escapeHtml(rk)}</td>${cells}${rt}</tr>`;
    })
    .join('');

  let totalsRow = '';
  if (showColTotals && model.colTotals && model.rowKeys.length > 0) {
    const cells = model.colTotals.map((v) => `<td style="${cellBase};font-weight:bold${totalTop}">${fmt(v)}</td>`).join('');
    const gt = showRowTotals ? `<td style="${cellBase};font-weight:bold${totalTop}">${fmt(model.grandTotal)}</td>` : '';
    totalsRow = `<tr><td style="${cellBase};text-align:left;font-weight:bold${totalTop}">Total</td>${cells}${gt}</tr>`;
  }

  return `<div style="${elementCss(el)}"><table style="border-collapse:collapse;width:100%;font-size:${el.style?.fontSize ?? 9}px">${header}<tbody>${bodyRows}${totalsRow}</tbody></table></div>`;
}

// Shapes render by their geometric kind (props.shape), mirroring the designer's
// ElementRenderer so the exported PDF matches the canvas.
function renderShape(el: CanvasElement): string {
  const s = el.style ?? {};
  const p = el.props as { shape?: unknown; rotation?: unknown };
  const shape = String(p.shape ?? 'rectangle');
  const fill = s.backgroundColor ? escapeHtml(s.backgroundColor) : '';
  const bw = s.borderWidth ?? 0;
  const bc = escapeHtml(s.borderColor ?? '#111827');
  const rotation = typeof p.rotation === 'number' && Number.isFinite(p.rotation) ? p.rotation : 0;
  const rot = rotation ? `;transform:rotate(${rotation}deg);transform-origin:center` : '';
  const pos = `position:absolute;left:${el.x}px;top:${el.y}px;width:${el.w}px;height:${el.h}px`;
  if (shape === 'line') {
    const th = Math.max(1, bw || 2);
    return `<div style="${pos};display:flex;align-items:center${rot}"><div style="width:100%;height:${th}px;background:${fill || bc}"></div></div>`;
  }
  if (shape === 'triangle') {
    const stroke = bw ? `stroke:${bc};stroke-width:${bw};stroke-linejoin:round` : 'stroke:none';
    return `<svg style="${pos}${rot}" viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points="50,1 99,99 1,99" fill="${fill || 'transparent'}" style="${stroke}" vector-effect="non-scaling-stroke"/></svg>`;
  }
  const radius = shape === 'ellipse' ? '50%' : s.borderRadius != null ? `${s.borderRadius}px` : '0';
  const border = bw ? `;border:${bw}px solid ${bc}` : '';
  const bg = fill ? `;background:${fill}` : '';
  return `<div style="${pos};box-sizing:border-box;border-radius:${radius}${border}${bg}${rot}"></div>`;
}

// ─── Element → HTML ──────────────────────────────────────────────────────────────

function elementToHtml(
  el: CanvasElement,
  data: Record<string, unknown[]>,
  pageIndex: number,
  totalPages: number,
): string {
  if (!el.visible) return '';
  // Display condition applies to EVERY element type (not just the `conditional`
  // wrapper): a falsy condition hides the element, matching the live preview.
  if (!evaluateConditional(el.conditionalExpr, firstRow(el.props['datasourceId'] as string | undefined, data))) return '';
  const css = elementCss(el);

  switch (el.type) {
    case 'text': {
      // Auto-fit: shrink the font just enough that the text fits the box, so a
      // title that fit on one line in the designer doesn't wrap into a clipped
      // second row under Puppeteer's (wider) fallback font.
      const txt = resolveText(el, data);
      const st = el.style ?? {};
      const fitted = fitTextFontSize(txt, {
        width: el.w,
        height: el.h,
        fontSize: st.fontSize ?? 12,
        padding: st.padding ?? 0,
      });
      // Conditional color: first matching rule per target (text / background).
      const txtSource = firstRow(el.props['datasourceId'] as string | undefined, data);
      const txtCondValue = el.binding ? resolvePath(el.binding, txtSource) : txt;
      const txtCond = resolveConditionalColors(el.props['colorRules'] as ColorRule[] | undefined, txtCondValue, txtSource);
      const txtExtra = `${txtCond.textColor ? `;color:${escapeHtml(txtCond.textColor)}` : ''}${txtCond.background ? `;background-color:${escapeHtml(txtCond.background)}` : ''}`;
      return `<div style="${css};font-size:${fitted}px${txtExtra}">${escapeHtml(txt)}</div>`;
    }

    case 'number': {
      // Bound value wins over the static props.value; format with the SHARED helper
      // so the backend PDF matches the designer canvas + the other engines exactly.
      const source = firstRow(el.props['datasourceId'] as string | undefined, data);
      const raw = el.binding ? resolvePath(el.binding, source) : el.props['value'];
      const txt = formatNumberValue(raw, {
        decimals: el.props['decimals'] as number | undefined,
        thousandsSeparator: el.props['thousandsSeparator'] as boolean | undefined,
        prefix: el.props['prefix'] as string | undefined,
        suffix: el.props['suffix'] as string | undefined,
        showSign: el.props['showSign'] as boolean | undefined,
      });
      const st = el.style ?? {};
      const fitted = fitTextFontSize(txt, { width: el.w, height: el.h, fontSize: st.fontSize ?? 12, padding: st.padding ?? 0 });
      const numCond = resolveConditionalColors(el.props['colorRules'] as ColorRule[] | undefined, raw, source);
      const numExtra = `${numCond.textColor ? `;color:${escapeHtml(numCond.textColor)}` : ''}${numCond.background ? `;background-color:${escapeHtml(numCond.background)}` : ''}`;
      return `<div style="${css};font-size:${fitted}px${numExtra}">${escapeHtml(txt)}</div>`;
    }

    case 'page-number':
      // Honor prefix/suffix/format props (C-1). pageIndex is 0-based.
      return `<div style="${css}">${escapeHtml(formatPageNumber(el.props, pageIndex + 1, totalPages))}</div>`;

    case 'image': {
      // Resolve {{token}} placeholders in the URL against the datasource row (C-1).
      const url = interpolateTokens(String(el.props['url'] ?? el.props['src'] ?? ''), firstRow(el.props['datasourceId'] as string | undefined, data));
      if (!url) return '';
      return `<img style="${css}" src="${escapeHtml(url)}" alt="" />`;
    }

    case 'shape':
      return renderShape(el);

    case 'table':
      return renderTable(el, data);

    case 'pivot':
      return renderPivot(el, data);

    case 'chart':
      return `<div style="${css}">${renderChartSvg(el, data)}</div>`;

    case 'qr': {
      const dsId = el.props['datasourceId'] as string | undefined;
      const source = firstRow(dsId, data);
      const raw = String(el.props['value'] ?? el.props['url'] ?? '');
      const value = interpolateTokens(raw, source);
      if (!value) return `<div style="${css}"></div>`;
      const uri = renderQrDataUri(value);
      return `<img style="${css}" src="${uri}" alt="QR" />`;
    }

    case 'barcode': {
      const dsId = el.props['datasourceId'] as string | undefined;
      const source = firstRow(dsId, data);
      const value = interpolateTokens(String(el.props['value'] ?? ''), source);
      return `<div style="${css}">${renderBarcodeSvg(value, el.w, el.h)}</div>`;
    }

    case 'signature': {
      // Honor signer name / label props (C-1), matching the frontend engine.
      const source = firstRow(el.props['datasourceId'] as string | undefined, data);
      const label = interpolateTokens(String(el.props['label'] ?? el.props['caption'] ?? 'Firma digital'), source);
      const signerName = interpolateTokens(String(el.props['signerName'] ?? el.props['signer'] ?? ''), source);
      const nameHtml = signerName
        ? `<span style="position:absolute;top:4px;left:4px;font-size:9px;color:#111827">${escapeHtml(signerName)}</span>`
        : '';
      return `<div style="${css};border:1px solid #000000">${nameHtml}<span style="position:absolute;bottom:2px;left:2px;font-size:8px;color:#666666">${escapeHtml(label)}</span></div>`;
    }

    case 'signature-field': {
      // Interactive native signature field. The actual widget is overlaid by the
      // inline signing layer; in the rendered PDF we draw a dashed box at the same
      // x/y/w/h so the printed placeholder matches the overlay.
      const role = String(el.props['signerRole'] ?? '');
      const roleHtml = role
        ? `<span style="position:absolute;bottom:2px;left:4px;font-size:8px;color:#9ca3af">${escapeHtml(role)}</span>`
        : '';
      return `<div style="${css};border:1.5px dashed #ef4444;border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:10px;color:#b91c1c">${escapeHtml('Firma')}${roleHtml}</div>`;
    }

    case 'conditional': {
      const dsId = el.props['datasourceId'] as string | undefined;
      const source = firstRow(dsId, data);
      if (!evaluateConditional(el.conditionalExpr, source)) return '';
      const children = (el.props['children'] as CanvasElement[] | undefined) ?? [];
      const inner = children.map((c) => elementToHtml(c, data, pageIndex, totalPages)).join('\n');
      return `<div style="${css}">${inner}</div>`;
    }

    default: {
      // Exhaustiveness guard — a new ElementType must be handled above.
      const _exhaustive: never = el.type;
      return _exhaustive;
    }
  }
}

// ─── Page → HTML ─────────────────────────────────────────────────────────────────

// A header/footer band that prints on EVERY page (top or bottom), full width.
// Its elements use x/y relative to the band (absolute within it), mirroring how
// the designer renders the zone. Returns '' when the zone is disabled/empty.
function zoneToHtml(
  zone: CanvasZone | undefined,
  data: Record<string, unknown[]>,
  pageW: number,
  pageH: number,
  index: number,
  totalPages: number,
  where: 'header' | 'footer',
): string {
  if (!zone || zone.enabled === false || !zone.elements?.length) return '';
  const h = zone.height ?? 40;
  const top = where === 'footer' ? pageH - h : 0;
  const inner = zone.elements.map((el) => elementToHtml(el, data, index, totalPages)).join('\n');
  return `<div class="report-${where}" style="position:absolute;top:${top}px;left:0;width:${pageW}px;height:${h}px;overflow:hidden">${inner}</div>`;
}

function pageToHtml(
  page: CanvasPage,
  data: Record<string, unknown[]>,
  index: number,
  totalPages: number,
  font: string,
  header: CanvasZone | undefined,
  footer: CanvasZone | undefined,
  watermark?: string,
): string {
  let [pw, ph] = PAGE_SIZES[page.size] ?? PAGE_SIZES['A4']!;
  if (page.orientation === 'landscape') [pw, ph] = [ph, pw];

  // The header is a band reserved at the top of the page (matching the designer,
  // which stacks header → body → footer). The body must therefore start BELOW it
  // — otherwise content placed at the top of the body (y≈0 in the designer, which
  // sits just under the header band there) collides with the header in the PDF.
  // We offset the whole body down by the header band height; the footer keeps its
  // own reserved band at the bottom.
  const headerOffset = header && header.enabled !== false ? header.height ?? 40 : 0;

  // Page elements use ABSOLUTE page coordinates (matching the designer + the
  // @react-pdf engine) — they are NOT inset by the margins; the margins are a
  // design guide the author lays content within. They ARE inset by the reserved
  // header band (headerOffset) so the body never overlaps the header.
  const elementsHtml = page.elements.map((el) => elementToHtml(el, data, index, totalPages)).join('\n');
  const bodyHtml = `<div class="report-body" style="position:absolute;top:${headerOffset}px;left:0;width:${pw}px;height:${ph - headerOffset}px;overflow:hidden">${elementsHtml}</div>`;
  const headerHtml = zoneToHtml(header, data, pw, ph, index, totalPages, 'header');
  const footerHtml = zoneToHtml(footer, data, pw, ph, index, totalPages, 'footer');

  const watermarkHtml = watermark
    ? `<div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) rotate(-45deg);font-size:72px;color:rgba(150,150,150,0.18);font-weight:bold;pointer-events:none;white-space:nowrap">${escapeHtml(watermark)}</div>`
    : '';

  return `<div class="report-page" data-page-${index} style="position:relative;width:${pw}px;height:${ph}px;font-family:${escapeHtml(font)};page-break-after:always;overflow:hidden">
${headerHtml}
${bodyHtml}
${footerHtml}
  ${watermarkHtml}
</div>`;
}

// ─── Public entry point ──────────────────────────────────────────────────────────

/**
 * Render a full multi-page report canvas to a self-contained HTML document
 * string suitable for Puppeteer's `page.setContent` + `page.pdf`.
 *
 * @param canvas  The designer canvas state (real `@ga10/shared` CanvasState).
 * @param data    Resolved datasource rows keyed by datasource id.
 * @param options Optional render options (e.g. a watermark stamp).
 */
export function renderCanvasHtml(
  canvas: CanvasState,
  data: Record<string, unknown[]>,
  options: RenderCanvasHtmlOptions = {},
): string {
  const font = canvas.theme?.fontFamily ?? 'Arial, sans-serif';
  // Split overflowing tables onto continuation pages before laying anything out.
  const allPages = paginateCanvasTables(canvas, data).pages ?? [];
  const pages = allPages
    .map((page, i) => pageToHtml(page, data, i, allPages.length, font, canvas.header, canvas.footer, options.watermark))
    .join('\n');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: ${escapeHtml(font)}; }
  .report-page:last-child { page-break-after: auto; }
  table { border-collapse: collapse; }
  img { display: block; }
</style>
</head>
<body>
${pages}
</body>
</html>`;
}
