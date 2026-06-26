// Element-formula evaluator — pure, eval-free, client+server-safe.
//
// A scalar element (text/number/…) can carry a `formula` string authored by the
// designer's ExpressionBuilder. The assisted builder emits aggregate calls over
// the element's datasource — `SUM(ds.field)`, `COUNT(ds)`, `AVG(ds.field)`,
// `MIN/MAX/FIRST/LAST(ds.field)` — and the raw/AI modes can emit arithmetic with
// `{{field}}` references (e.g. `{{precio}} * {{cantidad}}`).
//
// This single evaluator is shared by BOTH the live preview (TextElement, in the
// browser) and the server render pre-pass (resolve-canvas), so a formula shows
// the SAME value on the canvas as it does in the generated PDF — no drift.
//
// The aggregate `alias` (the part before the dot) is decorative: rows are already
// scoped to the element's datasource by the caller, so `AVG(ds.x)`, `AVG(rows.x)`
// and `AVG(anything.x)` all aggregate the same `x` column. (The previous server
// engine only matched the literal `rows.` form, so the `ds.` form the UI suggests
// silently produced a wrong value.)
//
// Returns `null` when the formula is NOT one this evaluator handles (system
// tokens like `{{currentDate}}`, formula.js functions like `ROUND(...)`, or
// `AI.*`). The caller falls back to the AI/formulajs server engine for those.

import { evaluateCalc } from './calc-eval';

export type AggFnName = 'SUM' | 'COUNT' | 'AVG' | 'MIN' | 'MAX' | 'FIRST' | 'LAST';

// FN(alias)  or  FN(alias.field)  — alias and field are simple identifiers.
const AGG_RE = /^\s*(SUM|COUNT|AVG|MIN|MAX|FIRST|LAST)\s*\(\s*([A-Za-z_]\w*)(?:\.([A-Za-z_]\w*))?\s*\)\s*$/;

function toNumOrNull(v: unknown): number | null {
  if (typeof v === 'number') return Number.isNaN(v) ? null : v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}

function aggregate(fn: AggFnName, rows: Record<string, unknown>[], field: string | undefined): unknown {
  if (fn === 'COUNT') return rows.length;
  if (fn === 'FIRST') return field ? (rows[0]?.[field] ?? null) : null;
  if (fn === 'LAST') return field ? (rows[rows.length - 1]?.[field] ?? null) : null;

  // SUM/AVG/MIN/MAX need a numeric column.
  if (!field) return null;
  const nums = rows
    .map((r) => toNumOrNull(r[field]))
    .filter((n): n is number => n !== null);

  switch (fn) {
    case 'SUM': return nums.reduce((acc, n) => acc + n, 0);
    case 'AVG': return nums.length ? nums.reduce((acc, n) => acc + n, 0) / nums.length : 0;
    case 'MIN': return nums.length ? Math.min(...nums) : 0;
    case 'MAX': return nums.length ? Math.max(...nums) : 0;
  }
}

/**
 * Evaluate a scalar element's `formula` against the rows of its datasource.
 *
 * - Aggregate `FN(alias.field)` / `COUNT(alias)` → computed over `rows`.
 * - Anything else → evaluated as a calc expression against the FIRST row
 *   (arithmetic, `{{field}}` refs, string ops, `Math.*`, `Date`).
 *
 * Returns `{ value }` when handled, or `null` when the formula is outside this
 * evaluator's scope (system tokens / formula.js / AI), so the caller can fall
 * back to the server formula engine.
 */
// A designer-authored formula is a short expression (an aggregate call or a line
// of arithmetic). Anything wildly longer is pathological input, not a real
// formula — bail to the caller's fallback rather than run the parser on it. The
// cap is generous so no legitimate formula is ever rejected (no preview↔PDF drift).
const MAX_FORMULA_LEN = 4000;

export function evalElementFormula(
  formula: string,
  rows: Record<string, unknown>[],
): { value: unknown } | null {
  const src = (formula ?? '').trim();
  if (!src) return { value: '' };
  if (src.length > MAX_FORMULA_LEN) return null;

  const agg = AGG_RE.exec(src);
  if (agg) {
    return { value: aggregate(agg[1] as AggFnName, rows, agg[3]) };
  }

  // Arithmetic / {{field}} / string / Math / Date against the first row.
  const r = evaluateCalc(src, rows[0] ?? {});
  return r.ok ? { value: r.value } : null;
}
