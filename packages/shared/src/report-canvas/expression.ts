// Report Designer — pure, client+server-safe expression evaluator (SD-2).
//
// Evaluates the whitelist `Expression` union against a map of data-source
// row arrays and a resolved-variable map. No `eval`, no `Function()`, no
// arbitrary code execution — only the five aggregate functions (sum / avg /
// count / min / max), field references, and variable references.
//
// Exported from `@ga10/shared` so both the browser preview (RD-2) and the
// server renderer (RD-3) share the same evaluation logic without drift.
//
// Usage:
//   const ctx: EvalContext = {
//     dataSources: { main: rows },
//     variables: {},         // pre-resolved variable values (start empty)
//   };
//   // variables are resolved in dependency order before evaluating expressions
//   const value = evaluateExpression(expr, ctx);

import type {
  AggregateExpression,
  Expression,
  FieldRefExpression,
  VariableRefExpression,
} from '../types/report-canvas';

// ─── Public types ────────────────────────────────────────────────────────────

/** A map of data-source id → the array of rows returned by the query. */
export type DataSourceRows = Record<string, Record<string, unknown>[]>;

/**
 * The evaluation context for a single render pass.
 * `variables` grows as variables are resolved in order.
 */
export interface EvalContext {
  /** Map of data-source id → rows (each row is a plain Record). */
  dataSources: DataSourceRows;
  /**
   * Pre-resolved variable values (keyed by variable name).
   * Populate by calling `resolveVariables` before rendering.
   */
  variables: Record<string, unknown>;
  /**
   * The current detail-row for field-ref expressions inside a detail band.
   * `undefined` outside a repeating band.
   */
  currentRow?: Record<string, unknown>;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function toNumber(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function getRows(ctx: EvalContext, dataSourceId: string): Record<string, unknown>[] {
  return ctx.dataSources[dataSourceId] ?? [];
}

function getColumnValues(rows: Record<string, unknown>[], column: string): number[] {
  return rows.map((r) => toNumber(r[column]));
}

// ─── Aggregate evaluator ─────────────────────────────────────────────────────

function evalAggregate(expr: AggregateExpression, ctx: EvalContext): number {
  const rows = getRows(ctx, expr.dataSourceId);

  if (expr.fn === 'count') {
    return rows.length;
  }

  if (!expr.column) {
    // count already handled above; others require a column
    return 0;
  }

  const values = getColumnValues(rows, expr.column);
  if (values.length === 0) return 0;

  switch (expr.fn) {
    case 'sum':
      return values.reduce((acc, v) => acc + v, 0);
    case 'avg':
      return values.reduce((acc, v) => acc + v, 0) / values.length;
    case 'min':
      return Math.min(...values);
    case 'max':
      return Math.max(...values);
    default: {
      // TypeScript exhaustiveness — should never reach here
      const _exhaustive: never = expr.fn;
      return 0;
    }
  }
}

// ─── Field-ref evaluator ─────────────────────────────────────────────────────

function evalFieldRef(expr: FieldRefExpression, ctx: EvalContext): unknown {
  // Inside a detail band: use the current row for the binding's data source.
  if (ctx.currentRow !== undefined && expr.dataSourceId) {
    return ctx.currentRow[expr.column] ?? null;
  }
  // Outside a detail band: return the first row's value (summary/title context).
  const rows = getRows(ctx, expr.dataSourceId);
  return rows[0]?.[expr.column] ?? null;
}

// ─── Variable-ref evaluator ──────────────────────────────────────────────────

function evalVariableRef(expr: VariableRefExpression, ctx: EvalContext): unknown {
  const value = ctx.variables[expr.variable];
  if (value === undefined) {
    // Variable not yet resolved — return null (ordering must be guaranteed by
    // the caller via `resolveVariables`).
    return null;
  }
  return value;
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Evaluate a single `Expression` against the given context.
 *
 * - `AggregateExpression` → always returns a `number`.
 * - `FieldRefExpression` → returns the column value from the current row or
 *   the first row of the data source.
 * - `VariableRefExpression` → returns the pre-resolved variable value.
 *
 * No `eval` — only the five whitelisted aggregate functions, field refs, and
 * variable refs (SD-2).
 */
export function evaluateExpression(expr: Expression, ctx: EvalContext): unknown {
  switch (expr.kind) {
    case 'aggregate':
      return evalAggregate(expr, ctx);
    case 'field':
      return evalFieldRef(expr, ctx);
    case 'variable':
      return evalVariableRef(expr, ctx);
    default: {
      // TypeScript exhaustiveness guard
      const _exhaustive: never = expr;
      return null;
    }
  }
}

/**
 * Resolve all canvas `Variable` definitions into a flat `Record<name, value>`
 * map. Variables are processed **in declaration order** — if variable B
 * references variable A, A must come first in the `variables` array.
 *
 * Returns the populated variables map, ready to merge into an `EvalContext`.
 */
export function resolveVariables(
  variables: Array<{ name: string; expr: Expression; scope: string }>,
  dataSources: DataSourceRows,
): Record<string, unknown> {
  const resolved: Record<string, unknown> = {};
  const ctx: EvalContext = { dataSources, variables: resolved };

  for (const v of variables) {
    resolved[v.name] = evaluateExpression(v.expr, ctx);
  }

  return resolved;
}
