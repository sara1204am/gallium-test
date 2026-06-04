import type { CanvasElement, CanvasPage, CanvasState } from '@ga10/shared';
import {
  interpolateTokens,
  evaluateConditional,
  formatPageNumber,
  computeBarcodeGeometry,
  cellValueFor,
} from '@ga10/shared';
import React from 'react';
import {
  Document,
  Image,
  Page,
  StyleSheet,
  Text as PDFText,
  View,
  Svg,
  Rect as SvgRect,
  Line as SvgLine,
  // biome-ignore lint/suspicious/noExplicitAny: react-pdf SVG Text has overly strict types
  Text as SvgTextStrict,
  Path,
  Circle as SvgCircle,
  renderToBuffer,
} from '@react-pdf/renderer';
// biome-ignore lint/suspicious/noExplicitAny: bypass react-pdf SVG Text prop strictness
const SvgText = SvgTextStrict as any;
import QRCode from 'qrcode';

// Derive style type from View's own props to avoid depending on @react-pdf/stylesheet directly
type PDFStyle = React.ComponentPropsWithoutRef<typeof View>['style'];

export class UnsupportedElementError extends Error {
  constructor(public readonly elementType: string) {
    super(`Element type '${elementType}' is not supported in the frontend PDF engine`);
    this.name = 'UnsupportedElementError';
  }
}

const baseStyles = StyleSheet.create({
  pageContent: { flex: 1, position: 'relative' },
});

// @react-pdf uses uppercase for Letter and Legal; A-sizes are fine as-is
const PAGE_SIZE_MAP: Record<string, string> = {
  A3: 'A3',
  A4: 'A4',
  A5: 'A5',
  Letter: 'LETTER',
  Legal: 'LEGAL',
};

function toReactPdfPageSize(size: string): string {
  return PAGE_SIZE_MAP[size] ?? 'A4';
}

/** First row of the element's bound datasource (or {} when none). */
function sourceRow(el: CanvasElement, data: Record<string, unknown[]>): Record<string, unknown> {
  const dsId = el.props['datasourceId'] as string | undefined;
  return (dsId ? (data[dsId]?.[0] as Record<string, unknown> | undefined) : undefined) ?? {};
}

function resolveText(el: CanvasElement, data: Record<string, unknown[]>): string {
  const source = sourceRow(el, data);
  if (el.binding) {
    const val = el.binding
      .split('.')
      .reduce<unknown>(
        (obj, key) =>
          obj != null && typeof obj === 'object'
            ? (obj as Record<string, unknown>)[key]
            : undefined,
        source,
      );
    if (val != null) return String(val);
  }
  // Resolve any {{token}} placeholders in the text against the datasource row so
  // dynamic text matches the backend renderer (finding C-1). System tokens were
  // already baked in by the render pre-pass (P1-5); this fills per-row data tokens.
  return interpolateTokens(String(el.props['text'] ?? el.props['content'] ?? ''), source);
}

function elementStyle(el: CanvasElement): PDFStyle {
  const s = el.style ?? {};
  return {
    position: 'absolute',
    left: el.x,
    top: el.y,
    width: el.w,
    height: el.h,
    fontSize: s.fontSize ?? 12,
    fontWeight: s.fontWeight === 'bold' ? 'bold' : 'normal',
    fontStyle: s.fontStyle === 'italic' ? 'italic' : 'normal',
    color: s.color ?? '#000000',
    backgroundColor: s.backgroundColor,
    textAlign: s.textAlign as 'left' | 'right' | 'center' | 'justify' | undefined,
    borderWidth: s.borderWidth,
    borderColor: s.borderColor,
    borderRadius: s.borderRadius,
    padding: s.padding,
  } as PDFStyle;
}

async function renderElement(
  el: CanvasElement,
  data: Record<string, unknown[]>,
): Promise<React.ReactElement | null> {
  if (!el.visible) return null;

  const s = elementStyle(el);

  switch (el.type) {
    case 'text': {
      return React.createElement(
        PDFText,
        { key: el.id, style: s },
        resolveText(el, data),
      );
    }

    case 'table': {
      const dsId = el.props['datasourceId'] as string | undefined;
      const rows = ((dsId ? data[dsId] : undefined) ?? []) as Record<string, unknown>[];

      type TC = { field: string; header: string; width?: number; format?: string; visible?: boolean; expression?: string };
      const rawCols = (el.props['columns'] as TC[] | undefined) ?? [];
      const columns = rawCols.filter((c) => c.visible !== false);
      if (columns.length === 0) return null;

      // ── Column widths: distribute proportionally so they always sum to el.w ──
      const MIN_COL = 28;
      const rawWidths = columns.map((c) => Math.max(MIN_COL, c.width ?? 0));
      const rawTotal  = rawWidths.reduce((a, b) => a + b, 0);
      // If no widths defined at all, spread equally
      const baseWidths = rawTotal === 0
        ? columns.map(() => el.w / columns.length)
        : rawWidths.map((w) => w === MIN_COL && !columns[rawWidths.indexOf(w)]?.width
            ? (el.w - rawWidths.filter((rw) => rw > MIN_COL).reduce((a, b) => a + b, 0)) / rawWidths.filter((rw) => rw === MIN_COL).length
            : w);
      // Scale to fit exactly within el.w
      const total = baseWidths.reduce((a, b) => a + b, 0);
      const scale = total > 0 ? el.w / total : 1;
      const colWidths = baseWidths.map((w) => Math.max(MIN_COL, w * scale));

      const striped    = Boolean(el.props['striped']);
      const showHeader = el.props['showHeader'] !== false;
      const fs         = el.style?.fontSize ?? 9;

      // Cell container: overflow hidden clips text that doesn't fit
      const cell = (w: number, bg?: string): PDFStyle => ({
        width: w,
        borderRightWidth: 0.5,
        borderBottomWidth: 0.5,
        borderColor: '#e5e7eb',
        padding: '3 4',
        overflow: 'hidden',
        backgroundColor: bg,
      } as PDFStyle);

      // maxLines clips text to 1 line; overflow:'hidden' on the View clips anything that escapes
      // biome-ignore lint/suspicious/noExplicitAny: maxLines is valid react-pdf prop but missing from typedefs
      const txtHdr: any  = { fontSize: fs, fontWeight: 'bold', color: '#374151', maxLines: 1 };
      // biome-ignore lint/suspicious/noExplicitAny: maxLines is valid react-pdf prop but missing from typedefs
      const txtCell: any = { fontSize: fs, color: '#374151', maxLines: 1 };

      // Format a raw cell value
      function fmt(raw: unknown, format?: string): string {
        if (raw == null) return '';
        if (format === 'date') {
          try { return new Date(String(raw)).toLocaleDateString('es-AR'); } catch { return String(raw); }
        }
        if (format === 'number' || format === 'currency') {
          const n = Number(raw);
          if (!isNaN(n)) return format === 'currency'
            ? new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'USD' }).format(n)
            : n.toLocaleString('es-AR');
        }
        return String(raw);
      }

      const headerRow = showHeader ? React.createElement(
        View, { key: 'hdr', style: { flexDirection: 'row', borderTopWidth: 0.5, borderLeftWidth: 0.5, borderColor: '#e5e7eb', backgroundColor: '#f1f5f9' } as PDFStyle },
        ...columns.map((col, ci) => React.createElement(
          View, { key: ci, style: cell(colWidths[ci]!) },
          React.createElement(PDFText, { style: txtHdr, }, col.header || col.field),
        )),
      ) : null;

      const dataRow = (row: Record<string, unknown>, ri: number) => React.createElement(
        View, { key: `r${ri}`, style: { flexDirection: 'row', borderLeftWidth: 0.5, borderColor: '#e5e7eb', backgroundColor: striped && ri % 2 === 1 ? '#f9fafb' : '#fff' } as PDFStyle },
        ...columns.map((col, ci) => React.createElement(
          View, { key: ci, style: cell(colWidths[ci]!) },
          React.createElement(PDFText, { style: txtCell, }, fmt(cellValueFor(row, col.field, col.expression), col.format)),
        )),
      );

      // groupBy: insert a group header row per distinct value (C-2 parity).
      const groupBy = el.props['groupBy'] as string | undefined;
      const groups: Array<{ key: string | null; rows: Record<string, unknown>[] }> =
        groupBy && columns.some((c) => c.field === groupBy)
          ? (() => {
              const map = new Map<string, Record<string, unknown>[]>();
              for (const r of rows) {
                const k = String(r[groupBy] ?? '');
                (map.get(k) ?? map.set(k, []).get(k)!).push(r);
              }
              return [...map.entries()].map(([key, rs]) => ({ key, rows: rs }));
            })()
          : [{ key: null, rows }];

      const bodyRows: React.ReactElement[] = [];
      let ri = 0;
      for (const g of groups) {
        if (g.key !== null) {
          bodyRows.push(React.createElement(
            View, { key: `g${g.key}`, style: { flexDirection: 'row', borderLeftWidth: 0.5, borderColor: '#e5e7eb', backgroundColor: '#eef2ff' } as PDFStyle },
            React.createElement(View, { style: cell(el.w) },
              React.createElement(PDFText, { style: { ...txtHdr } }, g.key || '—')),
          ));
        }
        for (const row of g.rows) bodyRows.push(dataRow(row, ri++));
      }

      // showTotals: a totals row summing numeric/currency columns (real sum).
      const showTotals = Boolean(el.props['showTotals']);
      const totalsRow = showTotals && rows.length > 0 ? React.createElement(
        View, { key: 'totals', style: { flexDirection: 'row', borderLeftWidth: 0.5, borderTopWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f1f5f9' } as PDFStyle },
        ...columns.map((col, ci) => {
          const isNum = col.format === 'number' || col.format === 'currency';
          const text = isNum
            ? fmt(rows.reduce((acc, r) => acc + (Number(r[col.field]) || 0), 0), col.format)
            : ci === 0 ? 'Total' : '';
          return React.createElement(View, { key: ci, style: cell(colWidths[ci]!) },
            React.createElement(PDFText, { style: txtHdr }, text));
        }),
      ) : null;

      return React.createElement(
        View,
        { key: el.id, style: { ...s, flexDirection: 'column' } as PDFStyle },
        ...(headerRow ? [headerRow] : []),
        ...bodyRows,
        ...(totalsRow ? [totalsRow] : []),
      );
    }

    case 'image': {
      // Resolve {{token}} placeholders in the URL against the datasource row (C-1).
      const url = interpolateTokens(String(el.props['url'] ?? el.props['src'] ?? ''), sourceRow(el, data));
      if (!url) return null;
      return React.createElement(Image, { key: el.id, src: url, style: s });
    }

    case 'page-number': {
      // Honor prefix/suffix/format props instead of a hardcoded "n / total" (C-1).
      return React.createElement(PDFText, {
        key: el.id,
        style: s,
        render: ({ pageNumber, totalPages }: { pageNumber: number; totalPages: number }) =>
          formatPageNumber(el.props, pageNumber, totalPages),
      });
    }

    case 'signature': {
      // Honor signature props (signer name / label / date) instead of a hardcoded
      // caption (C-1). Falls back to "Firma digital" when no label is set.
      const source = sourceRow(el, data);
      const label = interpolateTokens(String(el.props['label'] ?? el.props['caption'] ?? 'Firma digital'), source);
      const signerName = interpolateTokens(String(el.props['signerName'] ?? el.props['signer'] ?? ''), source);
      return React.createElement(
        View,
        { key: el.id, style: { ...s, borderWidth: 1, borderColor: '#000000' } as PDFStyle },
        ...(signerName
          ? [React.createElement(PDFText, { key: 'name', style: { fontSize: 9, color: '#111827', position: 'absolute', top: 4, left: 4 } as PDFStyle }, signerName)]
          : []),
        React.createElement(
          PDFText,
          { key: 'label', style: { fontSize: 8, color: '#666666', position: 'absolute', bottom: 2, left: 2 } as PDFStyle },
          label,
        ),
      );
    }

    case 'shape': {
      return React.createElement(View, { key: el.id, style: s });
    }

    case 'qr': {
      // Resolve {{token}} placeholders in the QR value against the datasource row (C-1).
      const qrValue = interpolateTokens(String(el.props['value'] ?? el.props['url'] ?? ''), sourceRow(el, data));
      if (!qrValue) return null;
      const dataUrl = await QRCode.toDataURL(qrValue, { width: el.w, margin: 1 });
      return React.createElement(Image, { key: el.id, src: dataUrl, style: s });
    }

    case 'conditional': {
      // Evaluate the condition against the datasource row; render children only
      // when it passes (C-1 — previously children were always rendered).
      if (!evaluateConditional(el.conditionalExpr, sourceRow(el, data))) return null;
      const children = (el.props['children'] as CanvasElement[] | undefined) ?? [];
      const rendered = await Promise.all(children.map((c) => renderElement(c, data)));
      const valid = rendered.filter((c): c is React.ReactElement => c !== null);
      return React.createElement(View, { key: el.id, style: s }, ...valid);
    }

    case 'chart': {
      const dsId   = el.props['datasourceId'] as string | undefined;
      const rows   = ((dsId ? data[dsId] : undefined) ?? []) as Record<string, unknown>[];
      const type   = String(el.props['chartType'] ?? 'bar');
      const xField = String(el.props['xField'] ?? '');
      const yField = String(el.props['yField'] ?? '');
      const color  = String(el.props['baseColor'] ?? '#2563eb');
      const W = el.w; const H = el.h;
      const PAD = { top: 10, right: 10, bottom: 28, left: 36 };
      const cW = W - PAD.left - PAD.right;
      const cH = H - PAD.top - PAD.bottom;

      if (rows.length === 0 || !xField || !yField) {
        return React.createElement(
          View, { key: el.id, style: { ...s, borderWidth: 1, borderColor: '#e5e7eb' } as PDFStyle },
          React.createElement(PDFText, { style: { fontSize: 9, color: '#9ca3af', textAlign: 'center', marginTop: 10 } as PDFStyle }, 'Gráfico — sin datos'),
        );
      }

      const palette = [color, '#7c3aed', '#059669', '#d97706', '#dc2626', '#0891b2', '#9333ea'];
      const yTicks = [0.25, 0.5, 0.75, 1];
      const yAxis = () => [
        React.createElement(SvgLine, { key: 'ay', x1: PAD.left, y1: PAD.top, x2: PAD.left, y2: PAD.top + cH, stroke: '#d1d5db', strokeWidth: 0.5 }),
        React.createElement(SvgLine, { key: 'ax', x1: PAD.left, y1: PAD.top + cH, x2: PAD.left + cW, y2: PAD.top + cH, stroke: '#d1d5db', strokeWidth: 0.5 }),
      ];

      // ── Bar ───────────────────────────────────────────────────────────────
      if (type === 'bar') {
        const labels = rows.map((r) => String(r[xField] ?? ''));
        const nums   = rows.map((r) => Number(r[yField] ?? 0));
        const maxVal = Math.max(...nums, 0.001);
        const n      = rows.length;
        const gap    = Math.max(1, cW * 0.04);
        const barW   = Math.max(2, (cW - gap * (n + 1)) / n);
        // Show every Nth label so they don't overlap (min 20pt per label)
        const labelEvery = Math.max(1, Math.ceil(20 / (barW + gap)));
        const maxChars   = Math.max(3, Math.floor((barW + gap) / 3.5));

        return React.createElement(
          View, { key: el.id, style: s as PDFStyle },
          React.createElement(
            Svg, { width: W, height: H },
            ...yAxis(),
            ...yTicks.map((f) =>
              React.createElement(React.Fragment, { key: f },
                React.createElement(SvgLine, { x1: PAD.left, y1: PAD.top + cH * (1 - f), x2: PAD.left + cW, y2: PAD.top + cH * (1 - f), stroke: '#f3f4f6', strokeWidth: 0.5 }),
                React.createElement(SvgText, { x: PAD.left - 3, y: PAD.top + cH * (1 - f) + 3, fontSize: 6, fill: '#9ca3af', textAnchor: 'end' as string }, String(Math.round(maxVal * f))),
              )
            ),
            ...rows.map((_, i) => {
              const v  = Math.max(0, nums[i]!);
              const bH = (v / maxVal) * cH;
              const bX = PAD.left + gap + i * (barW + gap);
              const bY = PAD.top + cH - bH;
              return React.createElement(React.Fragment, { key: i },
                React.createElement(SvgRect, { x: bX, y: bY, width: barW, height: bH, fill: color, rx: 1 }),
                ...(i % labelEvery === 0 ? [React.createElement(SvgText, { x: bX + barW / 2, y: PAD.top + cH + 10, fontSize: 6, fill: '#6b7280', textAnchor: 'middle' as string }, labels[i]!.slice(0, maxChars))] : []),
              );
            }),
          ),
        );
      }

      // ── Scatter ───────────────────────────────────────────────────────────
      if (type === 'scatter') {
        const xVals  = rows.map((r) => Number(r[xField] ?? 0));
        const yVals  = rows.map((r) => Number(r[yField] ?? 0));
        const xMin   = Math.min(...xVals);
        const xMax   = Math.max(...xVals, xMin + 0.001);
        const yMax   = Math.max(...yVals, 0.001);
        const scaleX = (v: number) => PAD.left + ((v - xMin) / (xMax - xMin)) * cW;
        const scaleY = (v: number) => PAD.top + cH - (v / yMax) * cH;
        const fmtN   = (v: number) => String(Number.isInteger(v) ? v : v.toFixed(1));

        return React.createElement(
          View, { key: el.id, style: s as PDFStyle },
          React.createElement(
            Svg, { width: W, height: H },
            ...yAxis(),
            ...yTicks.map((f) =>
              React.createElement(React.Fragment, { key: f },
                React.createElement(SvgLine, { x1: PAD.left, y1: PAD.top + cH * (1 - f), x2: PAD.left + cW, y2: PAD.top + cH * (1 - f), stroke: '#f3f4f6', strokeWidth: 0.5 }),
                React.createElement(SvgText, { x: PAD.left - 3, y: PAD.top + cH * (1 - f) + 3, fontSize: 6, fill: '#9ca3af', textAnchor: 'end' as string }, fmtN(yMax * f)),
              )
            ),
            // X axis labels: min, mid, max
            React.createElement(SvgText, { x: scaleX(xMin), y: PAD.top + cH + 10, fontSize: 6, fill: '#6b7280', textAnchor: 'middle' as string }, fmtN(xMin)),
            React.createElement(SvgText, { x: scaleX((xMin + xMax) / 2), y: PAD.top + cH + 10, fontSize: 6, fill: '#6b7280', textAnchor: 'middle' as string }, fmtN((xMin + xMax) / 2)),
            React.createElement(SvgText, { x: scaleX(xMax), y: PAD.top + cH + 10, fontSize: 6, fill: '#6b7280', textAnchor: 'middle' as string }, fmtN(xMax)),
            // Points
            ...rows.map((_, i) =>
              React.createElement(SvgCircle, { key: i, cx: scaleX(xVals[i]!), cy: scaleY(yVals[i]!), r: 3, fill: color, fillOpacity: 0.75 }),
            ),
          ),
        );
      }

      // ── Radar ─────────────────────────────────────────────────────────────
      if (type === 'radar') {
        const labels = rows.map((r) => String(r[xField] ?? ''));
        const nums   = rows.map((r) => Number(r[yField] ?? 0));
        const maxVal = Math.max(...nums, 0.001);
        const n      = rows.length;
        const cx     = W / 2; const cy = H / 2;
        const R      = Math.min(W, H) / 2 - 22;
        const spoke  = (i: number, r: number) => {
          const a = (i * 2 * Math.PI / n) - Math.PI / 2;
          return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
        };
        const dataPath = (() => {
          const pts = nums.map((v, i) => spoke(i, (Math.max(0, v) / maxVal) * R));
          return `M ${pts[0]!.x} ${pts[0]!.y} ${pts.slice(1).map((p) => `L ${p.x} ${p.y}`).join(' ')} Z`;
        })();

        return React.createElement(
          View, { key: el.id, style: s as PDFStyle },
          React.createElement(
            Svg, { width: W, height: H },
            // Grid rings
            ...[0.25, 0.5, 0.75, 1].map((f) => {
              const pts = Array.from({ length: n }, (_, i) => spoke(i, R * f));
              const d   = `M ${pts[0]!.x} ${pts[0]!.y} ${pts.slice(1).map((p) => `L ${p.x} ${p.y}`).join(' ')} Z`;
              return React.createElement(Path, { key: f, d, fill: 'none', stroke: '#e5e7eb', strokeWidth: 0.5 });
            }),
            // Spokes
            ...Array.from({ length: n }, (_, i) => {
              const end = spoke(i, R);
              return React.createElement(SvgLine, { key: i, x1: cx, y1: cy, x2: end.x, y2: end.y, stroke: '#e5e7eb', strokeWidth: 0.5 });
            }),
            // Data polygon
            React.createElement(Path, { d: dataPath, fill: color, fillOpacity: 0.3, stroke: color, strokeWidth: 1.5 }),
            // Data points
            ...nums.map((v, i) => {
              const p = spoke(i, (Math.max(0, v) / maxVal) * R);
              return React.createElement(SvgCircle, { key: i, cx: p.x, cy: p.y, r: 2.5, fill: color });
            }),
            // Spoke labels
            ...labels.map((lbl, i) => {
              const p      = spoke(i, R + 10);
              const anchor = p.x < cx - 4 ? 'end' : p.x > cx + 4 ? 'start' : 'middle';
              return React.createElement(SvgText, { key: i, x: p.x, y: p.y + 2, fontSize: 6, fill: '#6b7280', textAnchor: anchor as string }, lbl.slice(0, 12));
            }),
          ),
        );
      }

      // ── Line ─────────────────────────────────────────────────────────────
      if (type === 'line') {
        const labels = rows.map((r) => String(r[xField] ?? ''));
        const nums   = rows.map((r) => Number(r[yField] ?? 0));
        const maxVal = Math.max(...nums, 0.001);
        const n      = rows.length;
        const step   = n > 1 ? cW / (n - 1) : cW;
        const pts    = rows.map((_, i) => ({
          x: PAD.left + i * step,
          y: PAD.top + cH - (Math.max(0, nums[i]!) / maxVal) * cH,
          label: labels[i] ?? '',
        }));
        const labelEvery = Math.max(1, Math.ceil(20 / step));
        const maxChars   = Math.max(3, Math.floor(step / 3.5));

        return React.createElement(
          View, { key: el.id, style: s as PDFStyle },
          React.createElement(
            Svg, { width: W, height: H },
            ...yAxis(),
            ...yTicks.map((f) =>
              React.createElement(React.Fragment, { key: f },
                React.createElement(SvgLine, { x1: PAD.left, y1: PAD.top + cH * (1 - f), x2: PAD.left + cW, y2: PAD.top + cH * (1 - f), stroke: '#f3f4f6', strokeWidth: 0.5 }),
                React.createElement(SvgText, { x: PAD.left - 3, y: PAD.top + cH * (1 - f) + 3, fontSize: 6, fill: '#9ca3af', textAnchor: 'end' as string }, String(Math.round(maxVal * f))),
              )
            ),
            React.createElement(Path, { d: `M ${pts[0]!.x} ${PAD.top + cH} ${pts.map((p) => `L ${p.x} ${p.y}`).join(' ')} L ${pts[pts.length - 1]!.x} ${PAD.top + cH} Z`, fill: color, fillOpacity: 0.12, stroke: 'none' }),
            React.createElement(Path, { d: `M ${pts.map((p) => `${p.x} ${p.y}`).join(' L ')}`, stroke: color, strokeWidth: 1.5, fill: 'none' }),
            ...pts.map((p, i) =>
              React.createElement(React.Fragment, { key: i },
                React.createElement(SvgCircle, { cx: p.x, cy: p.y, r: 2.5, fill: color }),
                ...(i % labelEvery === 0 ? [React.createElement(SvgText, { x: p.x, y: PAD.top + cH + 10, fontSize: 6, fill: '#6b7280', textAnchor: 'middle' as string }, p.label.slice(0, maxChars))] : []),
              )
            ),
          ),
        );
      }

      // ── Pie / Doughnut ───────────────────────────────────────────────────
      if (type === 'pie' || type === 'doughnut') {
        const grouped = new Map<string, number>();
        for (const r of rows) {
          const k   = String(r[xField] ?? '?');
          const raw = yField ? Number(r[yField] ?? 0) : 1;
          grouped.set(k, (grouped.get(k) ?? 0) + (isNaN(raw) ? 1 : raw));
        }
        const pieLabels = [...grouped.keys()];
        const pieNums   = [...grouped.values()];
        const total     = pieNums.reduce((a, b) => a + b, 0) || 1;

        // Reserve bottom strip for legend (2-column, ~12pt per row)
        const legendRows = Math.ceil(pieLabels.length / 2);
        const legendH    = legendRows * 12 + 8;
        const pieH       = Math.max(40, H - legendH);
        const cx = W / 2; const cy = pieH / 2;
        const R  = Math.min(W, pieH) / 2 - 8;
        const inner = type === 'doughnut' ? R * 0.5 : 0;

        let angle = -Math.PI / 2;
        const slices = pieNums.map((v, i) => {
          const sweep = (v / total) * 2 * Math.PI;
          const x1 = cx + R * Math.cos(angle);
          const y1 = cy + R * Math.sin(angle);
          const x2 = cx + R * Math.cos(angle + sweep);
          const y2 = cy + R * Math.sin(angle + sweep);
          const xi1 = cx + inner * Math.cos(angle);
          const yi1 = cy + inner * Math.sin(angle);
          const xi2 = cx + inner * Math.cos(angle + sweep);
          const yi2 = cy + inner * Math.sin(angle + sweep);
          const large = sweep > Math.PI ? 1 : 0;
          const d = inner > 0
            ? `M ${xi1} ${yi1} L ${x1} ${y1} A ${R} ${R} 0 ${large} 1 ${x2} ${y2} L ${xi2} ${yi2} A ${inner} ${inner} 0 ${large} 0 ${xi1} ${yi1} Z`
            : `M ${cx} ${cy} L ${x1} ${y1} A ${R} ${R} 0 ${large} 1 ${x2} ${y2} Z`;
          angle += sweep;
          return { d, fill: palette[i % palette.length]!, label: pieLabels[i] ?? '', pct: Math.round((v / total) * 100) };
        });

        return React.createElement(
          View, { key: el.id, style: { ...s, flexDirection: 'column' } as PDFStyle },
          // Pie SVG
          React.createElement(
            Svg, { width: W, height: pieH },
            ...slices.map((sl, i) => React.createElement(Path, { key: i, d: sl.d, fill: sl.fill, stroke: '#fff', strokeWidth: 0.5 })),
            ...(type === 'doughnut' ? [React.createElement(SvgText, { x: cx, y: cy + 3, fontSize: 8, fill: '#374151', textAnchor: 'middle' as string }, String(rows.length))] : []),
          ),
          // Legend
          React.createElement(
            View, { style: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 6, paddingBottom: 4 } as PDFStyle },
            ...slices.map((sl) =>
              React.createElement(
                View, { key: sl.label, style: { flexDirection: 'row', alignItems: 'center', width: W / 2 - 6, marginBottom: 2 } as PDFStyle },
                React.createElement(View, { style: { width: 7, height: 7, backgroundColor: sl.fill, borderRadius: 1, marginRight: 3, flexShrink: 0 } as PDFStyle }),
                React.createElement(PDFText, { style: { fontSize: 7, color: '#374151', flex: 1 } as PDFStyle }, `${sl.label.slice(0, 14)} ${sl.pct}%`),
              )
            ),
          ),
        );
      }

      // fallback for unknown chart types
      return React.createElement(
        View, { key: el.id, style: { ...s, borderWidth: 1, borderColor: '#e5e7eb', backgroundColor: '#f9fafb' } as PDFStyle },
        React.createElement(PDFText, { style: { fontSize: 9, color: '#9ca3af', textAlign: 'center', paddingTop: 10 } as PDFStyle }, `Gráfico: ${type}`),
      );
    }

    case 'barcode': {
      // Render a real (deterministic) barcode as SVG bars, matching the backend
      // renderer, instead of the value as plain text in a box (C-1).
      const val = interpolateTokens(String(el.props['value'] ?? ''), sourceRow(el, data));
      const { bars, barHeight, text } = computeBarcodeGeometry(val, el.h);
      return React.createElement(
        View, { key: el.id, style: s as PDFStyle },
        React.createElement(
          Svg, { width: el.w, height: el.h },
          React.createElement(SvgRect, { x: 0, y: 0, width: el.w, height: el.h, fill: '#ffffff' }),
          ...bars.map((b, i) =>
            React.createElement(SvgRect, { key: i, x: b.x, y: 2, width: b.width, height: barHeight, fill: '#000000' }),
          ),
          React.createElement(SvgText, { x: el.w / 2, y: el.h - 3, fontSize: 9, fill: '#000000', textAnchor: 'middle' as string, fontFamily: 'Courier' }, text),
        ),
      );
    }

    // subreport requires recursive Puppeteer rendering; backend engine only
    case 'subreport':
      throw new UnsupportedElementError('subreport');

    default: {
      const _exhaustive: never = el.type;
      throw new UnsupportedElementError(_exhaustive);
    }
  }
}

export interface RenderOptions {
  /**
   * When set, overlays diagonal repeated text across every page (e.g. an
   * "unofficial copy" notice for public reports). The string itself is the
   * caller's responsibility to localise — the public route passes the i18n
   * value; this engine treats it as opaque text.
   */
  watermark?: string;
}

// Build the repeated diagonal watermark overlay for a single page. It sits on
// top of the page content (rendered last) but uses a low-opacity grey so the
// underlying report stays legible.
function renderWatermark(text: string): React.ReactElement {
  const ROWS = 6;
  const COLS = 3;
  const cells: React.ReactElement[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      cells.push(
        React.createElement(
          PDFText,
          {
            key: `wm-${r}-${c}`,
            style: {
              width: `${100 / COLS}%`,
              textAlign: 'center',
              fontSize: 20,
              color: '#9ca3af',
              opacity: 0.25,
              transform: 'rotate(-35deg)',
            } as PDFStyle,
          },
          text,
        ),
      );
    }
  }
  return React.createElement(
    View,
    {
      key: 'watermark',
      // Cover the whole page, sit above content, never intercept layout.
      style: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
      } as PDFStyle,
    },
    ...cells,
  );
}

async function renderPage(
  page: CanvasPage,
  data: Record<string, unknown[]>,
  index: number,
  options: RenderOptions,
): Promise<React.ReactElement> {
  const rendered = await Promise.all(page.elements.map((el) => renderElement(el, data)));
  const children = rendered.filter((c): c is React.ReactElement => c !== null);

  if (options.watermark) {
    children.push(renderWatermark(options.watermark));
  }

  return React.createElement(
    Page,
    {
      key: index,
      size: toReactPdfPageSize(page.size) as 'A4',
      orientation: page.orientation,
      style: { padding: 0 } as PDFStyle,
    },
    React.createElement(View, { style: baseStyles.pageContent }, ...children),
  );
}

export async function generatePdfBuffer(
  canvas: CanvasState,
  resolvedData: Record<string, unknown[]> = {},
  options: RenderOptions = {},
): Promise<Buffer> {
  const pages = await Promise.all(
    canvas.pages.map((page, i) => renderPage(page, resolvedData, i, options)),
  );

  const doc = React.createElement(Document, null, ...pages);
  return renderToBuffer(doc);
}
