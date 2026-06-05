import { describe, it, expect } from 'vitest';
import { selectEngine } from './engine-selector';

describe('selectEngine', () => {
  it('forces backend on complex charts', () => {
    expect(selectEngine({ hasComplexCharts: true })).toBe('backend');
  });

  it('forces backend over 500 rows', () => {
    expect(selectEngine({ dataRowCount: 501 })).toBe('backend');
  });

  it('stays frontend for a simple small report', () => {
    expect(selectEngine({ pageCount: 1, dataRowCount: 10 })).toBe('frontend');
  });

  it('respects an explicit non-auto requestedEngine', () => {
    expect(selectEngine({ requestedEngine: 'frontend', requiresSignature: true })).toBe('frontend');
  });
});

describe('selectEngine — DocuSeal', () => {
  it('forces backend when requiresDocusealSignature is true', () => {
    expect(selectEngine({ requiresDocusealSignature: true })).toBe('backend');
  });

  it('stays frontend for a simple report without the flag', () => {
    expect(selectEngine({ requiresDocusealSignature: false })).toBe('frontend');
  });

  it('still honors an explicit requestedEngine override', () => {
    expect(selectEngine({ requiresDocusealSignature: true, requestedEngine: 'frontend' })).toBe('frontend');
  });
});
