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
}

/**
 * Resolve the conditional text color for a table cell: the first rule whose
 * condition holds wins; returns undefined when no rule matches (caller falls back
 * to the column's static color). `{{value}}` resolves to the cell value and every
 * row field is also available (e.g. "{{stock}} === 0"). Shared by the canvas
 * preview AND all render engines so the output matches the designer exactly.
 */
export function resolveCellColor(
  rules: ColorRule[] | undefined,
  cellValue: unknown,
  row: Record<string, unknown>,
): string | undefined {
  if (!rules || rules.length === 0) return undefined;
  const source = { ...row, value: cellValue };
  for (const rule of rules) {
    if (rule?.color && rule.condition && evaluateConditional(rule.condition, source)) {
      return rule.color;
    }
  }
  return undefined;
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
