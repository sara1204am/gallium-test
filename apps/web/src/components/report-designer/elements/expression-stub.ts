// Report Designer — design-mode expression evaluator (RD-2).
//
// A deliberately lightweight whitelist evaluator (`sum/avg/count/min/max` +
// field refs, no `eval`) that shows preview values for bound KPI / field
// elements ON THE EDITING CANVAS. It is intentionally simpler than the server
// evaluator in `@ga10/shared/report-canvas/expression`, which threads canvas
// variable scope and runs against the full result set for the live preview and
// the PDF. `variable` refs cannot be resolved at this layer and yield `null`.

import type { Expression } from '@ga10/shared';

/** A data-source row as the evaluator consumes it. */
export type ExpressionRow = Record<string, unknown>;

/**
 * Evaluate a whitelisted {@link Expression} over a set of rows.
 *
 * Contracted signature (RD-3 owns the real implementation):
 *   `evaluateExpression(expr, rows) => number | string | null`
 *
 * Implements the safe aggregate subset so the designer canvas shows meaningful
 * numbers. `field` refs return the first row's column value; `variable` refs
 * cannot be resolved here (no variable table at this layer) and yield `null` —
 * the server evaluator threads variable scope.
 */
export function evaluateExpression(
  expr: Expression,
  rows: ExpressionRow[],
): number | string | null {
  switch (expr.kind) {
    case 'field': {
      const first = rows[0];
      if (!first) return null;
      const value = first[expr.column];
      return isPreviewScalar(value) ? value : null;
    }
    case 'variable':
      // Variable resolution needs the canvas variable table — RD-3's evaluator
      // threads it; the stub cannot, so a preview shows the placeholder.
      return null;
    case 'aggregate':
      return evaluateAggregate(expr.fn, expr.column, rows);
    default: {
      // Exhaustiveness guard — a new Expression variant must update this stub.
      const _never: never = expr;
      return _never;
    }
  }
}

/** A value the preview can render directly as a scalar. */
function isPreviewScalar(v: unknown): v is number | string {
  return typeof v === 'number' || typeof v === 'string';
}

/** Coerce a cell value to a finite number, or `null` if it is not numeric. */
function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** The safe aggregate subset of the whitelist. */
function evaluateAggregate(
  fn: import('@ga10/shared').ExpressionFunction,
  column: string | undefined,
  rows: ExpressionRow[],
): number | null {
  if (fn === 'count') return rows.length;
  if (!column) return null;
  const nums = rows
    .map((r) => toNumber(r[column]))
    .filter((n): n is number => n !== null);
  if (nums.length === 0) return fn === 'sum' ? 0 : null;
  switch (fn) {
    case 'sum':
      return nums.reduce((a, b) => a + b, 0);
    case 'avg':
      return nums.reduce((a, b) => a + b, 0) / nums.length;
    case 'min':
      return Math.min(...nums);
    case 'max':
      return Math.max(...nums);
    default:
      return null;
  }
}
