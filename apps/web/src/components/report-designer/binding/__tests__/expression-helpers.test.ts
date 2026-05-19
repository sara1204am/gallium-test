import { describe, expect, it } from 'vitest';

import type { ColumnMeta } from '@ga10/shared';

import {
  EXPRESSION_FUNCTIONS,
  aggregateNeedsColumn,
  defaultExpression,
  describeExpression,
  validateExpression,
} from '../expression-helpers';

const COLUMNS: Record<string, ColumnMeta[]> = {
  main: [
    { key: 'name', label: 'Name', dataType: 'string' },
    { key: 'amount', label: 'Amount', dataType: 'currency', aggregatable: true },
  ],
};

describe('aggregateNeedsColumn', () => {
  it('is false only for count', () => {
    expect(aggregateNeedsColumn('count')).toBe(false);
    for (const fn of EXPRESSION_FUNCTIONS) {
      if (fn !== 'count') expect(aggregateNeedsColumn(fn)).toBe(true);
    }
  });
});

describe('describeExpression', () => {
  it('describes an aggregate with a column', () => {
    expect(
      describeExpression({
        kind: 'aggregate',
        fn: 'sum',
        dataSourceId: 'main',
        column: 'amount',
      }),
    ).toBe('sum(main.amount)');
  });
  it('describes a count without a column', () => {
    expect(
      describeExpression({
        kind: 'aggregate',
        fn: 'count',
        dataSourceId: 'main',
      }),
    ).toBe('count(main)');
  });
  it('describes a field reference', () => {
    expect(
      describeExpression({ kind: 'field', dataSourceId: 'main', column: 'name' }),
    ).toBe('main.name');
  });
  it('describes a variable reference', () => {
    expect(
      describeExpression({ kind: 'variable', variable: 'total' }),
      // biome-ignore lint/suspicious/noTemplateCurlyInString: literal ${name} is the variable-ref display syntax
    ).toBe('${total}');
  });
});

describe('defaultExpression', () => {
  it('builds a count aggregate over the first data source', () => {
    const expr = defaultExpression('aggregate', {
      dataSourceIds: ['main'],
      variables: [],
    });
    expect(expr).toEqual({
      kind: 'aggregate',
      fn: 'count',
      dataSourceId: 'main',
    });
  });
  it('builds a field reference skeleton', () => {
    const expr = defaultExpression('field', {
      dataSourceIds: ['main'],
      variables: [],
    });
    expect(expr.kind).toBe('field');
  });
});

describe('validateExpression', () => {
  const ctx = { columnsByDataSource: COLUMNS, variableNames: ['total'] };

  it('accepts a valid count aggregate', () => {
    expect(
      validateExpression(
        { kind: 'aggregate', fn: 'count', dataSourceId: 'main' },
        ctx,
      ),
    ).toBeNull();
  });

  it('rejects a sum on a non-aggregatable column', () => {
    expect(
      validateExpression(
        { kind: 'aggregate', fn: 'sum', dataSourceId: 'main', column: 'name' },
        ctx,
      ),
    ).toBe('expr_error_not_aggregatable');
  });

  it('rejects a sum with no column', () => {
    expect(
      validateExpression(
        { kind: 'aggregate', fn: 'sum', dataSourceId: 'main' },
        ctx,
      ),
    ).toBe('expr_error_column_required');
  });

  it('rejects an unknown data source', () => {
    expect(
      validateExpression(
        { kind: 'field', dataSourceId: 'ghost', column: 'name' },
        ctx,
      ),
    ).toBe('expr_error_no_data_source');
  });

  it('rejects an unknown variable', () => {
    expect(
      validateExpression({ kind: 'variable', variable: 'ghost' }, ctx),
    ).toBe('expr_error_unknown_variable');
  });

  it('accepts a known variable reference', () => {
    expect(
      validateExpression({ kind: 'variable', variable: 'total' }, ctx),
    ).toBeNull();
  });
});
