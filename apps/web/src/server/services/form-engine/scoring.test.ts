import { describe, it, expect } from 'vitest';
import type { FormField } from '@ga10/shared';
import { computeScore } from './scoring.service';

describe('REQ-35 scoring', () => {
  it('sums per-option scores for a select', () => {
    const fields: FormField[] = [
      {
        name: 'risk',
        type: 'select',
        options: [
          { value: 'low', label: 'Low', score: 1 } as never,
          { value: 'high', label: 'High', score: 5 } as never,
        ],
      },
    ];
    const r = computeScore(fields, { risk: 'high' });
    expect(r.total).toBe(5);
  });

  it('sums multiselect option scores', () => {
    const fields: FormField[] = [
      {
        name: 'tags',
        type: 'multiselect',
        options: [
          { value: 'a', label: 'A', score: 2 } as never,
          { value: 'b', label: 'B', score: 3 } as never,
          { value: 'c', label: 'C', score: 7 } as never,
        ],
      },
    ];
    const r = computeScore(fields, { tags: ['a', 'c'] });
    expect(r.total).toBe(9);
  });

  it('uses the rating value as its own score', () => {
    const fields: FormField[] = [{ name: 'stars', type: 'rating' }];
    const r = computeScore(fields, { stars: 4 });
    expect(r.total).toBe(4);
  });

  it('matches a band when configured', () => {
    const fields: FormField[] = [
      {
        name: 'q',
        type: 'select',
        options: [{ value: 'x', label: 'X', score: 80 } as never],
      },
    ];
    const r = computeScore(fields, { q: 'x' }, {
      bands: [
        { min: 0, max: 30, label: 'red' },
        { min: 31, max: 60, label: 'yellow' },
        { min: 61, max: 100, label: 'green' },
      ],
    });
    expect(r.total).toBe(80);
    expect(r.band?.label).toBe('green');
  });
});
