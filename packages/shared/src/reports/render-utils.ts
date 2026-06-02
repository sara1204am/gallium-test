// Pure, framework-free rendering helpers shared by BOTH report engines — the
// @react-pdf frontend engine (apps/web) and the Puppeteer/HTML backend renderer
// (this package). Centralizing them here closes the "two divergent renderers"
// gap (finding C-1): token interpolation, conditional evaluation, page-number
// formatting and barcode geometry now have ONE implementation each.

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
