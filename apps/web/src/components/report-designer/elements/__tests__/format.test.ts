import { describe, expect, it } from 'vitest';

import {
  columnMetaFor,
  defaultFormatForDataType,
  describeBinding,
  formatValue,
  interpolateTokens,
  isFormatHint,
  resolveBindingValue,
} from '../format';
import type { ElementRenderData } from '../types';

const DATA: ElementRenderData = {
  rowsByDataSource: {
    main: [{ name: 'Ada', amount: 1000 }, { name: 'Alan', amount: 500 }],
  },
  variableValues: { total: 2, label: 'sum' },
  columnsByDataSource: {
    main: [
      { key: 'name', label: 'Name', dataType: 'string' },
      { key: 'amount', label: 'Amount', dataType: 'currency', aggregatable: true },
    ],
  },
};

describe('formatValue', () => {
  it('returns empty string for nullish values', () => {
    expect(formatValue(null)).toBe('');
    expect(formatValue(undefined)).toBe('');
  });

  it('formats integers without fraction digits', () => {
    expect(formatValue(1234, 'integer')).toBe('1,234');
  });

  it('formats currency', () => {
    expect(formatValue(1200, 'currency')).toBe('$1,200.00');
  });

  it('formats a percent', () => {
    expect(formatValue(0.25, 'percent')).toBe('25%');
  });

  it('formats a boolean as a checkmark or dash', () => {
    expect(formatValue(true, 'boolean')).toBe('✓');
    expect(formatValue(false, 'boolean')).toBe('�—');
  });

  it('passes through text', () => {
    expect(formatValue('hello', 'text')).toBe('hello');
  });
});

describe('isFormatHint', () => {
  it('accepts known hints', () => {
    expect(isFormatHint('currency')).toBe(true);
    expect(isFormatHint('datetime')).toBe(true);
  });
  it('rejects unknown hints', () => {
    expect(isFormatHint('bogus')).toBe(false);
    expect(isFormatHint(undefined)).toBe(false);
  });
});

describe('defaultFormatForDataType', () => {
  it('maps column data types to default hints', () => {
    expect(defaultFormatForDataType('currency')).toBe('currency');
    expect(defaultFormatForDataType('number')).toBe('number');
    expect(defaultFormatForDataType('date')).toBe('date');
    expect(defaultFormatForDataType('string')).toBe('text');
  });
});

describe('resolveBindingValue', () => {
  it('resolves a variable binding from the variable table', () => {
    expect(resolveBindingValue({ variable: 'total' }, DATA)).toBe(2);
  });

  it('resolves a column binding from the detail row', () => {
    const data = { ...DATA, detailRow: { name: 'Grace' } };
    expect(
      resolveBindingValue({ dataSourceId: 'main', column: 'name' }, data),
    ).toBe('Grace');
  });

  it('falls back to the first sampled row when no detail row', () => {
    expect(
      resolveBindingValue({ dataSourceId: 'main', column: 'name' }, DATA),
    ).toBe('Ada');
  });

  it('returns undefined for an unknown variable', () => {
    expect(resolveBindingValue({ variable: 'missing' }, DATA)).toBeUndefined();
  });
});

describe('columnMetaFor', () => {
  it('finds the metadata for a column binding', () => {
    const meta = columnMetaFor({ dataSourceId: 'main', column: 'amount' }, DATA);
    expect(meta?.dataType).toBe('currency');
  });

  it('returns undefined for a variable binding', () => {
    expect(columnMetaFor({ variable: 'total' }, DATA)).toBeUndefined();
  });
});

describe('describeBinding', () => {
  it('describes a column binding', () => {
    expect(describeBinding({ dataSourceId: 'main', column: 'name' })).toBe(
      'main.name',
    );
  });
  it('describes a variable binding', () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: literal ${name} is the variable-ref display syntax
    expect(describeBinding({ variable: 'total' })).toBe('${total}');
  });
});

describe('interpolateTokens', () => {
  it('replaces known tokens', () => {
    expect(interpolateTokens('Hi {{name}}', { name: 'Ada' })).toBe('Hi Ada');
  });
  it('leaves unknown tokens untouched', () => {
    expect(interpolateTokens('{{x}}', { name: 'Ada' })).toBe('{{x}}');
  });
  it('returns text unchanged with no row', () => {
    expect(interpolateTokens('{{name}}', undefined)).toBe('{{name}}');
  });
});
