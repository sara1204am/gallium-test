// Unit tests for the whitelist expression evaluator (SD-2).
// Covers every aggregate function, field-ref, variable-ref, and edge cases.

import { describe, expect, it } from 'vitest';
import {
  evaluateExpression,
  resolveVariables,
  type EvalContext,
  type DataSourceRows,
} from './expression';
import type { Expression } from '../types/report-canvas';

// ─── Fixtures ────────────────────────────────────────────────────────────────

const ROWS: DataSourceRows = {
  main: [
    { id: 'a', value: 10, label: 'Alpha' },
    { id: 'b', value: 20, label: 'Beta' },
    { id: 'c', value: 30, label: 'Gamma' },
  ],
  empty: [],
};

function ctx(overrides: Partial<EvalContext> = {}): EvalContext {
  return { dataSources: ROWS, variables: {}, ...overrides };
}

// ─── Aggregate: count ────────────────────────────────────────────────────────

describe('evaluateExpression — aggregate: count', () => {
  it('counts rows in the data source', () => {
    const expr: Expression = { kind: 'aggregate', fn: 'count', dataSourceId: 'main' };
    expect(evaluateExpression(expr, ctx())).toBe(3);
  });

  it('returns 0 for an empty data source', () => {
    const expr: Expression = { kind: 'aggregate', fn: 'count', dataSourceId: 'empty' };
    expect(evaluateExpression(expr, ctx())).toBe(0);
  });

  it('returns 0 for an unknown data source id', () => {
    const expr: Expression = { kind: 'aggregate', fn: 'count', dataSourceId: 'unknown' };
    expect(evaluateExpression(expr, ctx())).toBe(0);
  });
});

// ─── Aggregate: sum ──────────────────────────────────────────────────────────

describe('evaluateExpression — aggregate: sum', () => {
  it('sums numeric column values', () => {
    const expr: Expression = { kind: 'aggregate', fn: 'sum', dataSourceId: 'main', column: 'value' };
    expect(evaluateExpression(expr, ctx())).toBe(60);
  });

  it('returns 0 for an empty data source', () => {
    const expr: Expression = { kind: 'aggregate', fn: 'sum', dataSourceId: 'empty', column: 'value' };
    expect(evaluateExpression(expr, ctx())).toBe(0);
  });

  it('coerces non-numeric values to 0', () => {
    const expr: Expression = { kind: 'aggregate', fn: 'sum', dataSourceId: 'main', column: 'label' };
    expect(evaluateExpression(expr, ctx())).toBe(0);
  });

  it('returns 0 when column is missing on entries', () => {
    const expr: Expression = { kind: 'aggregate', fn: 'sum', dataSourceId: 'main', column: 'noSuchCol' };
    expect(evaluateExpression(expr, ctx())).toBe(0);
  });
});

// ─── Aggregate: avg ──────────────────────────────────────────────────────────

describe('evaluateExpression — aggregate: avg', () => {
  it('computes the arithmetic mean', () => {
    const expr: Expression = { kind: 'aggregate', fn: 'avg', dataSourceId: 'main', column: 'value' };
    expect(evaluateExpression(expr, ctx())).toBe(20); // (10+20+30)/3
  });

  it('returns 0 for empty rows', () => {
    const expr: Expression = { kind: 'aggregate', fn: 'avg', dataSourceId: 'empty', column: 'value' };
    expect(evaluateExpression(expr, ctx())).toBe(0);
  });
});

// ─── Aggregate: min ──────────────────────────────────────────────────────────

describe('evaluateExpression — aggregate: min', () => {
  it('returns the minimum numeric value', () => {
    const expr: Expression = { kind: 'aggregate', fn: 'min', dataSourceId: 'main', column: 'value' };
    expect(evaluateExpression(expr, ctx())).toBe(10);
  });
});

// ─── Aggregate: max ──────────────────────────────────────────────────────────

describe('evaluateExpression — aggregate: max', () => {
  it('returns the maximum numeric value', () => {
    const expr: Expression = { kind: 'aggregate', fn: 'max', dataSourceId: 'main', column: 'value' };
    expect(evaluateExpression(expr, ctx())).toBe(30);
  });
});

// ─── Aggregate: missing column ───────────────────────────────────────────────

describe('evaluateExpression — aggregate: missing column guard', () => {
  it('returns 0 when column is omitted on a non-count aggregate', () => {
    // sum without a column — the guard returns 0 instead of throwing
    const expr: Expression = { kind: 'aggregate', fn: 'sum', dataSourceId: 'main' };
    expect(evaluateExpression(expr, ctx())).toBe(0);
  });
});

// ─── Field ref ───────────────────────────────────────────────────────────────

describe('evaluateExpression — field ref', () => {
  it('returns the column value from currentRow when inside a detail band', () => {
    const expr: Expression = { kind: 'field', dataSourceId: 'main', column: 'label' };
    const c = ctx({ currentRow: { id: 'x', value: 99, label: 'Xray' } });
    expect(evaluateExpression(expr, c)).toBe('Xray');
  });

  it('falls back to the first row when outside a detail band (no currentRow)', () => {
    const expr: Expression = { kind: 'field', dataSourceId: 'main', column: 'label' };
    expect(evaluateExpression(expr, ctx())).toBe('Alpha');
  });

  it('returns null when the data source is empty', () => {
    const expr: Expression = { kind: 'field', dataSourceId: 'empty', column: 'label' };
    expect(evaluateExpression(expr, ctx())).toBeNull();
  });

  it('returns null for an unknown column', () => {
    const expr: Expression = { kind: 'field', dataSourceId: 'main', column: 'noSuchCol' };
    expect(evaluateExpression(expr, ctx())).toBeNull();
  });
});

// ─── Variable ref ────────────────────────────────────────────────────────────

describe('evaluateExpression — variable ref', () => {
  it('returns the pre-resolved variable value', () => {
    const expr: Expression = { kind: 'variable', variable: 'total' };
    const c = ctx({ variables: { total: 42 } });
    expect(evaluateExpression(expr, c)).toBe(42);
  });

  it('returns null for an unresolved variable', () => {
    const expr: Expression = { kind: 'variable', variable: 'missing' };
    expect(evaluateExpression(expr, ctx())).toBeNull();
  });
});

// ─── resolveVariables ────────────────────────────────────────────────────────

describe('resolveVariables', () => {
  it('resolves a count aggregate variable', () => {
    const vars = [
      {
        name: 'total',
        expr: { kind: 'aggregate' as const, fn: 'count' as const, dataSourceId: 'main' },
        scope: 'report' as const,
      },
    ];
    const resolved = resolveVariables(vars, ROWS);
    expect(resolved['total']).toBe(3);
  });

  it('resolves a sum aggregate variable', () => {
    const vars = [
      {
        name: 'valueSum',
        expr: { kind: 'aggregate' as const, fn: 'sum' as const, dataSourceId: 'main', column: 'value' },
        scope: 'report' as const,
      },
    ];
    const resolved = resolveVariables(vars, ROWS);
    expect(resolved['valueSum']).toBe(60);
  });

  it('resolves a chain: varA → varB references varA', () => {
    const vars = [
      {
        name: 'count',
        expr: { kind: 'aggregate' as const, fn: 'count' as const, dataSourceId: 'main' },
        scope: 'report' as const,
      },
      {
        name: 'doubled',
        // variable ref — depends on 'count' above
        expr: { kind: 'variable' as const, variable: 'count' },
        scope: 'report' as const,
      },
    ];
    const resolved = resolveVariables(vars, ROWS);
    // 'doubled' resolves to the value of 'count' (3)
    expect(resolved['count']).toBe(3);
    expect(resolved['doubled']).toBe(3);
  });

  it('returns empty record for empty variables array', () => {
    expect(resolveVariables([], ROWS)).toEqual({});
  });
});
