import { describe, it, expect } from 'vitest';
import { applyTransforms } from './datasource-resolver';
import type { TransformStep } from '@ga10/shared';

const rows = [
  { name: 'Ada', age: 30, status: 'active' },
  { name: 'Bob', age: 25, status: 'inactive' },
  { name: 'Cy', age: 40, status: 'active' },
];

describe('applyTransforms (P1-5, eval-free)', () => {
  it('filters by equality', () => {
    const steps: TransformStep[] = [{ type: 'filter', expression: 'status === active' }];
    expect(applyTransforms(rows, steps).map((r) => r.name)).toEqual(['Ada', 'Cy']);
  });

  it('filters by numeric comparison', () => {
    const steps: TransformStep[] = [{ type: 'filter', expression: 'age > 28' }];
    expect(applyTransforms(rows, steps).map((r) => r.name)).toEqual(['Ada', 'Cy']);
  });

  it('sorts ascending and descending', () => {
    expect(applyTransforms(rows, [{ type: 'sort', expression: 'age' }]).map((r) => r.age)).toEqual([25, 30, 40]);
    expect(applyTransforms(rows, [{ type: 'sort', expression: 'age desc' }]).map((r) => r.age)).toEqual([40, 30, 25]);
  });

  it('limits row count', () => {
    expect(applyTransforms(rows, [{ type: 'limit', expression: '2' }])).toHaveLength(2);
  });

  it('maps (renames/copies) a column', () => {
    const out = applyTransforms(rows, [{ type: 'map', expression: 'fullName = name' }]);
    expect(out[0]).toMatchObject({ fullName: 'Ada', name: 'Ada' });
  });

  it('chains steps in order (filter → sort → limit)', () => {
    const steps: TransformStep[] = [
      { type: 'filter', expression: 'status === active' },
      { type: 'sort', expression: 'age desc' },
      { type: 'limit', expression: '1' },
    ];
    expect(applyTransforms(rows, steps).map((r) => r.name)).toEqual(['Cy']);
  });

  it('passes through on empty/unparseable steps (never throws)', () => {
    expect(applyTransforms(rows, [])).toEqual(rows);
    expect(applyTransforms(rows, [{ type: 'filter', expression: 'garbage expression' }])).toEqual(rows);
    expect(applyTransforms(rows, undefined)).toEqual(rows);
  });
});
