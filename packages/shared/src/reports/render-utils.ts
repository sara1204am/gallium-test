// Pure, framework-free rendering helpers shared by BOTH report engines — the
// @react-pdf frontend engine (apps/web) and the Puppeteer/HTML backend renderer
// (this package). Centralizing them here closes the "two divergent renderers"
// gap (finding C-1): token interpolation, conditional evaluation, page-number
// formatting and barcode geometry now have ONE implementation each.

import type { CanvasElement, CanvasState, CanvasZone } from '../types/reports';

/** Resolve a dotted field path (e.g. "persona.nombre") against a row object. */
export function resolvePath(path: string, source: Record<string, unknown>): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (obj, key) =>
        obj != null && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : undefined,
      source,
    );
}

/** Replace `{{token}}` occurrences using the provided row. Unknown tokens → ''. */
export function interpolateTokens(template: string, source: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, token: string) => {
    const val = resolvePath(token, source);
    return val != null ? String(val) : '';
  });
}

function unquote(v: string): string {
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  return v;
}

/**
 * Evaluate a conditional element's expression (e.g. "{{activo}} === true") with a
 * SAFE, eval-free comparison after token interpolation. Supported:
 *   <value> (===|!==|==|!=|>|<|>=|<=) <value>  |  a single truthy token.
 * An empty/unparseable expression defaults to TRUE (render children).
 */
export function evaluateConditional(expr: string | undefined, source: Record<string, unknown>): boolean {
  if (!expr || expr.trim() === '') return true;
  const resolved = interpolateTokens(expr, source).trim();

  const m = resolved.match(/^(.*?)\s*(===|!==|>=|<=|==|!=|>|<)\s*(.*)$/);
  if (m) {
    const left = unquote(m[1]!.trim());
    const op = m[2]!;
    const right = unquote(m[3]!.trim());
    const ln = Number(left);
    const rn = Number(right);
    const numeric = !Number.isNaN(ln) && !Number.isNaN(rn);
    switch (op) {
      case '===':
      case '==': return left === right;
      case '!==':
      case '!=': return left !== right;
      case '>':  return numeric && ln > rn;
      case '<':  return numeric && ln < rn;
      case '>=': return numeric && ln >= rn;
      case '<=': return numeric && ln <= rn;
    }
  }
  // Single value: truthy unless empty or a falsey literal.
  return resolved !== '' && resolved !== 'false' && resolved !== '0' && resolved !== 'null' && resolved !== 'undefined';
}

/**
 * Format a page-number element honoring its props (finding C-1):
 *   - `format: 'n'` (default) → "3";  `format: 'n/total'` → "3 / 10";
 *     `format: 'page-n'` (alias of explicit prefix) handled via prefix/suffix.
 *   - `prefix` / `suffix` wrap the rendered number(s).
 */
export function formatPageNumber(
  props: Record<string, unknown>,
  pageNumber: number,
  totalPages: number,
): string {
  const prefix = typeof props['prefix'] === 'string' ? (props['prefix'] as string) : '';
  const suffix = typeof props['suffix'] === 'string' ? (props['suffix'] as string) : '';
  const format = String(props['format'] ?? 'n');
  const body = format === 'n/total' || format === 'n-of-total'
    ? `${pageNumber} / ${totalPages}`
    : String(pageNumber);
  return `${prefix}${body}${suffix}`;
}

// ─── Conditional cell color (table columns) ──────────────────────────────────────

/** One conditional-color rule for a table column: when `condition` holds, the cell
 *  text uses `color`. Conditions are the same mini-expressions evaluateConditional
 *  understands (e.g. "{{value}} < 0"), with `{{value}}` bound to the cell value. */
export interface ColorRule {
  condition: string;
  color: string;
  /** Where the color applies — the text (default) or the background. */
  target?: 'text' | 'background';
}

/**
 * Resolve the first matching conditional color for the given `target` (default
 * 'text'): the first rule whose condition holds AND whose target matches wins;
 * undefined when none match (caller falls back to a static color). `{{value}}`
 * resolves to the cell value and every row field is also available (e.g.
 * "{{stock}} === 0"). Rules without an explicit target count as 'text'. Shared by
 * the canvas preview AND all render engines so the output matches the designer.
 */
export function resolveCellColor(
  rules: ColorRule[] | undefined,
  cellValue: unknown,
  row: Record<string, unknown>,
  target: 'text' | 'background' = 'text',
): string | undefined {
  if (!rules || rules.length === 0) return undefined;
  const source = { ...row, value: cellValue };
  for (const rule of rules) {
    if (
      rule?.color &&
      rule.condition &&
      (rule.target ?? 'text') === target &&
      evaluateConditional(rule.condition, source)
    ) {
      return rule.color;
    }
  }
  return undefined;
}

/** Conditional text + background colors from one rule list (for non-table
 * elements like `text` / `number`). First matching rule per target wins. */
export function resolveConditionalColors(
  rules: ColorRule[] | undefined,
  value: unknown,
  row: Record<string, unknown>,
): { textColor?: string; background?: string } {
  return {
    textColor: resolveCellColor(rules, value, row, 'text'),
    background: resolveCellColor(rules, value, row, 'background'),
  };
}

// ─── Visual conditional formatting (table columns) ───────────────────────────────
// Data bars, color scales and rule-based backgrounds — all computed as pure
// "decorations" (plain data, no engine primitives) so the canvas preview and the
// three render engines (@react-pdf, DOCX, backend HTML) paint identical output.
// `colorRules` (text color) and `backgroundRules` are independent rule lists; a
// column's BACKGROUND is owned by exactly one of: conditionalFormat (data-bar /
// color-scale) → backgroundRules → static backgroundColor.

/** Data-bar: a proportional bar painted behind the cell value. */
export interface DataBarFormat {
  kind: 'data-bar';
  color: string;
  /** Color for negative values (defaults to `color`). */
  negativeColor?: string;
  /** Fixed domain; when omitted the column's numeric min/max is used. */
  min?: number;
  max?: number;
}

/** Color scale: a 2- or 3-stop gradient mapped across the column's value domain. */
export interface ColorScaleStop {
  /** Anchor position: a fixed number, or 'min'/'mid'/'max' of the column domain. */
  at: number | 'min' | 'mid' | 'max';
  color: string;
}
export interface ColorScaleFormat {
  kind: 'color-scale';
  stops: ColorScaleStop[];
}

export type ConditionalFormat = DataBarFormat | ColorScaleFormat;

/** The per-column formatting config the decoration resolver reads. */
export interface ColumnFormatConfig {
  color?: string;
  backgroundColor?: string;
  /** Condition → text color (existing). */
  colorRules?: ColorRule[];
  /** Condition → cell background (independent of text color). */
  backgroundRules?: ColorRule[];
  /** Data-bar or color-scale; owns the cell background when present. */
  conditionalFormat?: ConditionalFormat;
}

export interface ColumnDomain {
  min: number;
  max: number;
}

/** Resolved, engine-agnostic decoration for one cell. */
export interface CellDecoration {
  /** Text color (conditional rule → static), or undefined. */
  textColor?: string;
  /** Solid cell background (rules / color-scale / static), or undefined. */
  background?: string;
  /** Proportional bar behind the value (data-bar mode), or undefined. */
  dataBar?: { widthPct: number; color: string };
}

function toNum(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}

/** Numeric min/max of a column across rows. Returns null when no numeric values. */
export function computeColumnDomain(
  rows: Record<string, unknown>[],
  field: string,
): ColumnDomain | null {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let found = false;
  for (const row of rows) {
    const n = toNum(row?.[field]);
    if (n === null) continue;
    found = true;
    if (n < min) min = n;
    if (n > max) max = n;
  }
  return found ? { min, max } : null;
}

function clamp01(n: number): number {
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1]!;
  if (h.length === 3) h = h[0]! + h[0]! + h[1]! + h[1]! + h[2]! + h[2]!;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function toHex2(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
}

function mixHex(a: string, b: string, t: number): string {
  const ca = parseHex(a);
  const cb = parseHex(b);
  if (!ca || !cb) return b;
  const r = ca[0] + (cb[0] - ca[0]) * t;
  const g = ca[1] + (cb[1] - ca[1]) * t;
  const bl = ca[2] + (cb[2] - ca[2]) * t;
  return `#${toHex2(r)}${toHex2(g)}${toHex2(bl)}`;
}

/** Readable text color (#000/#fff) for a given background (WCAG luminance). */
export function contrastText(bgHex: string): string {
  const c = parseHex(bgHex);
  if (!c) return '#000000';
  const lum = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  return lum > 0.6 ? '#111111' : '#ffffff';
}

/** Data-bar width (0–100%) + color for a value within a domain. */
export function computeDataBar(
  value: unknown,
  domain: ColumnDomain,
  cfg: DataBarFormat,
): { widthPct: number; color: string } | null {
  const n = toNum(value);
  if (n === null) return null;
  const lo = cfg.min ?? Math.min(0, domain.min);
  const hi = cfg.max ?? domain.max;
  const span = hi - lo;
  const pct = span <= 0 ? 0 : clamp01((n - lo) / span) * 100;
  const color = n < 0 && cfg.negativeColor ? cfg.negativeColor : cfg.color;
  return { widthPct: Math.round(pct * 10) / 10, color };
}

/** Interpolated background color for a value across a color scale. */
export function computeColorScale(
  value: unknown,
  domain: ColumnDomain,
  stops: ColorScaleStop[],
): string | null {
  const n = toNum(value);
  if (n === null || stops.length < 2) return null;
  const mid = (domain.min + domain.max) / 2;
  const resolved = stops
    .map((s) => ({
      pos: s.at === 'min' ? domain.min : s.at === 'max' ? domain.max : s.at === 'mid' ? mid : s.at,
      color: s.color,
    }))
    .sort((a, b) => a.pos - b.pos);
  const first = resolved[0]!;
  const last = resolved[resolved.length - 1]!;
  if (n <= first.pos) return first.color;
  if (n >= last.pos) return last.color;
  for (let i = 0; i < resolved.length - 1; i++) {
    const a = resolved[i]!;
    const b = resolved[i + 1]!;
    if (n >= a.pos && n <= b.pos) {
      const t = b.pos === a.pos ? 0 : (n - a.pos) / (b.pos - a.pos);
      return mixHex(a.color, b.color, t);
    }
  }
  return last.color;
}

/**
 * Resolve the full decoration (text color, background, data-bar) for one cell.
 * Background ownership precedence: conditionalFormat → backgroundRules → static
 * backgroundColor. Text color is independent (colorRules → static color), with an
 * auto-contrast fallback only when a color-scale paints the background and no
 * explicit text color applies. Pass `domain` for data-bar / color-scale columns.
 */
export function resolveCellDecoration(
  col: ColumnFormatConfig,
  cellValue: unknown,
  row: Record<string, unknown>,
  domain?: ColumnDomain | null,
): CellDecoration {
  const explicitText = resolveCellColor(col.colorRules, cellValue, row) ?? col.color;
  const cf = col.conditionalFormat;

  if (cf?.kind === 'data-bar' && domain) {
    const bar = computeDataBar(cellValue, domain, cf);
    return { textColor: explicitText, dataBar: bar ?? undefined };
  }
  if (cf?.kind === 'color-scale' && domain) {
    const bg = computeColorScale(cellValue, domain, cf.stops);
    if (bg) {
      return { textColor: explicitText ?? contrastText(bg), background: bg };
    }
  }

  const bg =
    resolveCellColor(col.colorRules, cellValue, row, 'background') ??
    resolveCellColor(col.backgroundRules, cellValue, row) ??
    col.backgroundColor;
  return { textColor: explicitText, background: bg };
}

// ─── Number formatting (the `number` element) ────────────────────────────────────

export interface NumberFormatOptions {
  /** Fixed fraction digits (default 2, clamped 0–10). */
  decimals?: number;
  /** Group the integer part with `,` thousands separators. */
  thousandsSeparator?: boolean;
  /** Text before the number (e.g. "$"). */
  prefix?: string;
  /** Text after the number (e.g. " USD"). */
  suffix?: string;
  /** Force a leading "+" on positive values (negatives always show "-"). */
  showSign?: boolean;
}

/**
 * Format a numeric value identically across the designer canvas AND all three
 * render engines (frontend @react-pdf, DOCX, backend HTML) — the single source of
 * truth for the `number` element so the PDF/Word output matches the canvas exactly.
 * Parses `value` to a number; returns '' for null/empty/NaN. The forced sign
 * precedes the prefix so "-$1,234.50" / "+$1,234.50" read naturally.
 */
export function formatNumberValue(value: unknown, opts: NumberFormatOptions = {}): string {
  if (value === null || value === undefined || value === '') return '';
  const num = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(num)) return '';

  const decimals = Math.max(0, Math.min(10, Math.trunc(opts.decimals ?? 2)));
  let body = Math.abs(num).toFixed(decimals);

  if (opts.thousandsSeparator) {
    const [intPart, fracPart] = body.split('.');
    const grouped = intPart!.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    body = fracPart !== undefined ? `${grouped}.${fracPart}` : grouped;
  }

  const sign = num < 0 ? '-' : opts.showSign && num > 0 ? '+' : '';
  return `${sign}${opts.prefix ?? ''}${body}${opts.suffix ?? ''}`;
}

/** A single barcode bar rectangle (geometry only — engines draw it). */
export interface BarcodeBar {
  x: number;
  width: number;
}

export interface BarcodeGeometry {
  bars: BarcodeBar[];
  barHeight: number;
  text: string;
}

/**
 * Deterministic Code-39-style bar geometry derived from the value's char codes.
 * Not a scan-perfect symbology, but a stable, non-empty visual barcode that BOTH
 * engines render identically (was text-in-a-box in the frontend engine, C-1).
 */
export function computeBarcodeGeometry(value: string, height: number): BarcodeGeometry {
  const chars = value.length > 0 ? value : ' ';
  const bars: BarcodeBar[] = [];
  let x = 2;
  for (let i = 0; i < chars.length; i++) {
    const code = chars.charCodeAt(i);
    for (let b = 0; b < 4; b++) {
      const wide = (code >> b) & 1;
      const bw = wide ? 3 : 1;
      if (b % 2 === 0) bars.push({ x, width: bw });
      x += bw + 1;
    }
  }
  return { bars, barHeight: Math.max(1, height - 16), text: value };
}

// ─── Text auto-fit ───────────────────────────────────────────────────────────────

/**
 * Shrink a font size just enough that `text` fits inside a box of `width`×`height`
 * (in px/pt) without clipping. Returns the original size when it already fits, and
 * never grows it. Multi-line content (explicit `\n`) and natural wrapping are both
 * accounted for. Used so a title that fit on one line in the designer doesn't wrap
 * into a clipped second row under the PDF engines' (wider) fallback font.
 *
 * It's a metrics-free estimate: average glyph advance ≈ 0.52em for proportional
 * sans-serif, line height ≈ 1.3. Approximate by design — it only ever reduces the
 * size, so a slightly conservative guess just yields marginally smaller text.
 */
export function fitTextFontSize(
  text: string,
  opts: { width: number; height: number; fontSize: number; padding?: number; min?: number },
): number {
  const base = opts.fontSize;
  const pad = opts.padding ?? 0;
  const min = opts.min ?? 6;
  const availW = opts.width - pad * 2 - 2; // small fudge for borders/rounding
  const availH = opts.height - pad * 2;
  if (!text || availW <= 0 || availH <= 0) return base;

  const CHAR_W = 0.52; // average glyph advance per em
  const LINE_H = 1.3;
  const hardLines = text.split('\n');

  for (let fs = base; fs >= min; fs -= 0.5) {
    const charsPerLine = Math.max(1, Math.floor(availW / (fs * CHAR_W)));
    let lines = 0;
    for (const hl of hardLines) lines += Math.max(1, Math.ceil((hl.length || 1) / charsPerLine));
    if (lines * fs * LINE_H <= availH) return fs;
  }
  return min;
}

// ─── User-authored label translation (i18n) ─────────────────────────────────────
//
// The designer is authored once but its output is viewed/exported/emailed in
// different languages. To let an author make a label translatable, we resolve
// the authored string AS A next-intl message key against the active message
// catalog: if it matches a key, the translated value is used; otherwise the
// string is returned verbatim. This makes "normal text" pass through untouched
// while a key like `quickLink.enable` (or nested `login.emailLabel`) resolves.
//
// Why a raw catalog lookup instead of next-intl's `t()`: the installed next-intl
// (3.26) THROWS on a missing key (no onError configured) and lacks `t.has()`, so
// `t('any literal label')` would crash rendering. A direct nested lookup is safe
// (never throws), handles dotted keys for free, and treats a miss as the literal.

/**
 * Resolve `text` as a translation key against `messages`. Returns the translated
 * string when the key exists, otherwise `text` unchanged. Strings containing a
 * `{{token}}` are returned as-is (they are data templates, never keys).
 */
export function translateLabel(
  text: string,
  messages: Record<string, unknown> | undefined,
): string {
  if (!messages || !text || text.includes('{{')) return text;
  const found = resolvePath(text, messages);
  return typeof found === 'string' ? found : text;
}

/** Translate every authored label string on one element (recursing children). */
function translateElementLabels(
  el: CanvasElement,
  messages: Record<string, unknown>,
): CanvasElement {
  const props: Record<string, unknown> = { ...el.props };

  // Free text / formula output baked into props.text, and the chart series label
  // (props.label) / signature caption (props.caption).
  for (const key of ['text', 'content', 'label', 'caption'] as const) {
    if (typeof props[key] === 'string') {
      props[key] = translateLabel(props[key] as string, messages);
    }
  }

  // Table column headers: columns is {field, header, ...}[] (or legacy string[]).
  if (Array.isArray(props['columns'])) {
    props['columns'] = (props['columns'] as unknown[]).map((c) =>
      c && typeof c === 'object' && typeof (c as { header?: unknown }).header === 'string'
        ? { ...(c as object), header: translateLabel((c as { header: string }).header, messages) }
        : c,
    );
  }

  // Conditional children are nested elements — recurse so their labels resolve.
  if (Array.isArray(props['children'])) {
    props['children'] = (props['children'] as CanvasElement[]).map((child) =>
      translateElementLabels(child, messages),
    );
  }

  return { ...el, props };
}

function translateZoneLabels(
  zone: CanvasZone | undefined,
  messages: Record<string, unknown>,
): CanvasZone | undefined {
  if (!zone) return zone;
  return { ...zone, elements: zone.elements.map((el) => translateElementLabels(el, messages)) };
}

/**
 * Return a copy of `canvas` with every authored label string resolved against
 * the message catalog (see {@link translateLabel}). Pure — does not mutate the
 * input. A nullish `messages` returns the canvas unchanged (no-op for callers
 * that have no locale available).
 */
export function translateCanvasLabels(
  canvas: CanvasState,
  messages: Record<string, unknown> | undefined,
): CanvasState {
  if (!messages) return canvas;
  return {
    ...canvas,
    pages: canvas.pages.map((p) => ({
      ...p,
      elements: p.elements.map((el) => translateElementLabels(el, messages)),
    })),
    header: translateZoneLabels(canvas.header, messages),
    footer: translateZoneLabels(canvas.footer, messages),
  };
}
