import { describe, it, expect } from 'vitest';
import { computeRowDiff } from './data-import-diff.service';

describe('computeRowDiff', () => {
  it('returns empty diff when nothing changed', () => {
    const before = { firstName: 'Alice', lastName: 'Smith', email: 'alice@test.com' };
    const after = { ...before, updatedAt: Date.now() };
    const diff = computeRowDiff(before, after);
    expect(Object.keys(diff)).toHaveLength(0);
  });

  it('reports all fields changed', () => {
    const before = { firstName: 'Alice', lastName: 'Smith' };
    const after = { firstName: 'Bob', lastName: 'Jones' };
    const diff = computeRowDiff(before, after);
    expect(Object.keys(diff)).toHaveLength(2);
    expect(diff.firstName).toEqual({ from: 'Alice', to: 'Bob' });
    expect(diff.lastName).toEqual({ from: 'Smith', to: 'Jones' });
  });

  it('reports some fields changed', () => {
    const before = { firstName: 'Alice', lastName: 'Smith', email: 'alice@test.com' };
    const after = { firstName: 'Alice', lastName: 'Jones', email: 'alice@test.com' };
    const diff = computeRowDiff(before, after);
    expect(Object.keys(diff)).toHaveLength(1);
    expect(diff.lastName).toEqual({ from: 'Smith', to: 'Jones' });
  });

  it('handles nested JSON fields', () => {
    const before = { address: { city: 'NYC', zip: '10001' }, tags: ['a', 'b'] };
    const after = { address: { city: 'LA', zip: '90001' }, tags: ['a', 'c'] };
    const diff = computeRowDiff(before, after);
    expect(diff.address).toBeDefined();
    expect(diff.tags).toBeDefined();
  });

  it('handles null before (new record)', () => {
    const after = { firstName: 'Alice', email: 'a@t.com' };
    const diff = computeRowDiff(null, after);
    expect(Object.keys(diff)).toHaveLength(2);
  });

  it('skips updatedAt and version keys', () => {
    const before = { firstName: 'A', updatedAt: 100, version: 1 };
    const after = { firstName: 'B', updatedAt: 200, version: 2 };
    const diff = computeRowDiff(before, after);
    expect(Object.keys(diff)).toEqual(['firstName']);
  });
});
