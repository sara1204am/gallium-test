// Report Designer — expression-builder helpers (RD-2).
//
// Pure helpers backing the whitelist expression builder UI. The whitelist
// (SD-2): `sum / avg / count / min / max` aggregates + field refs + variable
// refs. No general expression language, no `eval`.

import type {
  ColumnMeta,
  Expression,
  ExpressionFunction,
  Variable,
} from '@ga10/shared';

/** The whitelisted aggregate functions, in menu order. */
export const EXPRESSION_FUNCTIONS: readonly ExpressionFunction[] = [
  'sum',
  'avg',
  'count',
  'min',
  'max',
] as const;

/** True when the aggregate function requires a `column` (everything but count). */
export function aggregateNeedsColumn(fn: ExpressionFunction): boolean {
  return fn !== 'count';
}

/** The expression `kind` values, for the builder's mode switch. */
export type ExpressionKind = Expression['kind'];

/** The kinds the builder offers, in menu order. */
export const EXPRESSION_KINDS: readonly ExpressionKind[] = [
  'aggregate',
  'field',
  'variable',
] as const;

/**
 * Validate an {@link Expression} against the whitelist + the available data
 * sources / variables. Returns an i18n key describing the first problem, or
 * `null` when the expression is valid.
 */
export function validateExpression(
  expr: Expression,
  ctx: {
    columnsByDataSource: Record<string, ColumnMeta[]>;
    variableNames: readonly string[];
  },
): string | null {
  switch (expr.kind) {
    case 'aggregate': {
      const cols = ctx.columnsByDataSource[expr.dataSourceId];
      if (!cols) return 'expr_error_no_data_source';
      if (aggregateNeedsColumn(expr.fn)) {
        if (!expr.column) return 'expr_error_column_required';
        const col = cols.find((c) => c.key === expr.column);
        if (!col) return 'expr_error_unknown_column';
        if (!col.aggregatable) return 'expr_error_not_aggregatable';
      }
      return null;
    }
    case 'field': {
      const cols = ctx.columnsByDataSource[expr.dataSourceId];
      if (!cols) return 'expr_error_no_data_source';
      if (!cols.some((c) => c.key === expr.column)) {
        return 'expr_error_unknown_column';
      }
      return null;
    }
    case 'variable': {
      if (!ctx.variableNames.includes(expr.variable)) {
        return 'expr_error_unknown_variable';
      }
      return null;
    }
    default: {
      const _never: never = expr;
      return _never;
    }
  }
}

/**
 * A short human rendering of an expression — e.g. `sum(main.amount)`,
 * `main.full_name`, `${total}`. Used as the builder's read-back summary.
 */
export function describeExpression(expr: Expression): string {
  switch (expr.kind) {
    case 'aggregate':
      return aggregateNeedsColumn(expr.fn) && expr.column
        ? `${expr.fn}(${expr.dataSourceId}.${expr.column})`
        : `${expr.fn}(${expr.dataSourceId})`;
    case 'field':
      return `${expr.dataSourceId}.${expr.column}`;
    case 'variable':
      return `\${${expr.variable}}`;
    default: {
      const _never: never = expr;
      return _never;
    }
  }
}

/**
 * Build a fresh default {@link Expression} of the given kind — used when the
 * builder switches kind. Picks the first available data source / variable.
 */
export function defaultExpression(
  kind: ExpressionKind,
  ctx: {
    dataSourceIds: readonly string[];
    variables: readonly Variable[];
  },
): Expression {
  const firstDs = ctx.dataSourceIds[0] ?? '';
  switch (kind) {
    case 'aggregate':
      return { kind: 'aggregate', fn: 'count', dataSourceId: firstDs };
    case 'field':
      return { kind: 'field', dataSourceId: firstDs, column: '' };
    case 'variable':
      return { kind: 'variable', variable: ctx.variables[0]?.name ?? '' };
    default: {
      const _never: never = kind;
      return _never;
    }
  }
}
