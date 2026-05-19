import { describe, expect, it } from 'vitest';

import { evaluateExpression } from '../expression-stub';
import type { ExpressionRow } from '../expression-stub';

const ROWS: ExpressionRow[] = [
  { amount: 100, name: 'Ada' },
  { amount: 300, name: 'Alan' },
  { amount: 200, name: 'Grace' },
];

describe('evaluateExpression (RD-2 preview stub)', () => {
  it('counts rows', () => {
    expect(
      evaluateExpression(
        { kind: 'aggregate', fn: 'count', dataSourceId: 'main' },
        ROWS,
      ),
    ).toBe(3);
  });

  it('sums a column', () => {
    expect(
      evaluateExpression(
        { kind: 'aggregate', fn: 'sum', dataSourceId: 'main', column: 'amount' },
        ROWS,
      ),
    ).toBe(600);
  });

  it('averages a column', () => {
    expect(
      evaluateExpression(
        { kind: 'aggregate', fn: 'avg', dataSourceId: 'main', column: 'amount' },
        ROWS,
      ),
    ).toBe(200);
  });

  it('finds the minimum and maximum of a column', () => {
    expect(
      evaluateExpression(
        { kind: 'aggregate', fn: 'min', dataSourceId: 'main', column: 'amount' },
        ROWS,
      ),
    ).toBe(100);
    expect(
      evaluateExpression(
        { kind: 'aggregate', fn: 'max', dataSourceId: 'main', column: 'amount' },
        ROWS,
      ),
    ).toBe(300);
  });

  it('resolves a field reference to the first row value', () => {
    expect(
      evaluateExpression(
        { kind: 'field', dataSourceId: 'main', column: 'name' },
        ROWS,
      ),
    ).toBe('Ada');
  });

  it('returns null for a variable reference (no scope at this layer)', () => {
    expect(
      evaluateExpression({ kind: 'variable', variable: 'total' }, ROWS),
    ).toBeNull();
  });

  it('sums to zero over empty rows', () => {
    expect(
      evaluateExpression(
        { kind: 'aggregate', fn: 'sum', dataSourceId: 'main', column: 'amount' },
        [],
      ),
    ).toBe(0);
  });

  it('counts zero over empty rows', () => {
    expect(
      evaluateExpression(
        { kind: 'aggregate', fn: 'count', dataSourceId: 'main' },
        [],
      ),
    ).toBe(0);
  });
});
