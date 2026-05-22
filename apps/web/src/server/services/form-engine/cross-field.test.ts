import { describe, it, expect } from 'vitest';
import { evaluateCrossField } from './cross-field';

describe('REQ-15 cross-field rules', () => {
  it('passes a gte rule when endDate >= startDate', () => {
    const r = evaluateCrossField(
      [{ kind: 'gte', fields: ['endDate', 'startDate'], message: 'end before start' }],
      { startDate: '2025-01-01', endDate: '2025-02-01' },
    );
    expect(r).toEqual([]);
  });

  it('fails a gte rule when endDate < startDate', () => {
    const r = evaluateCrossField(
      [{ kind: 'gte', fields: ['endDate', 'startDate'], message: 'end before start' }],
      { startDate: '2025-02-01', endDate: '2025-01-01' },
    );
    expect(r).toEqual([{ fieldKey: 'endDate', message: 'end before start' }]);
  });

  it('flags sum-equals mismatches', () => {
    const r = evaluateCrossField(
      [{ kind: 'sum-equals', fields: ['a', 'b'], target: 'total', message: 'wrong total' }],
      { a: 2, b: 3, total: 6 },
    );
    expect(r).toEqual([{ fieldKey: 'total', message: 'wrong total' }]);
  });

  it('passes sum-equals when matching', () => {
    const r = evaluateCrossField(
      [{ kind: 'sum-equals', fields: ['a', 'b'], target: 'total', message: 'wrong total' }],
      { a: 2, b: 3, total: 5 },
    );
    expect(r).toEqual([]);
  });

  it('required-if fires only when the condition is met', () => {
    const rule = {
      kind: 'required-if' as const,
      field: 'spouseName',
      when: { field: 'married', equals: true },
      message: 'spouse name required',
    };
    expect(evaluateCrossField([rule], { married: false })).toEqual([]);
    expect(evaluateCrossField([rule], { married: true })).toEqual([
      { fieldKey: 'spouseName', message: 'spouse name required' },
    ]);
    expect(evaluateCrossField([rule], { married: true, spouseName: 'X' })).toEqual([]);
  });
});
