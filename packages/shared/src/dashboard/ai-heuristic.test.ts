import { describe, expect, it } from 'vitest';
import { aiSpecSchema } from '../schemas/dashboard';
import { generateHeuristicSpec, heuristicSpec, normalizeSpec } from './ai-heuristic';

describe('normalizeSpec', () => {
  it('clamps an out-of-contract spec into a valid AiWidgetSpec', () => {
    const spec = normalizeSpec(
      {
        title: 'x'.repeat(200),
        viz: 'nonsense',
        icon: 'not-a-pi-icon',
        tone: 'magenta',
        // metric fields supplied even though viz is invalid → falls back to metric
        trend: 9999,
        spark: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      },
      'fallback prompt',
    );
    expect(spec.viz).toBe('metric');
    expect(spec.title.length).toBeLessThanOrEqual(60);
    expect(spec.icon).toBe('pi-bolt');
    expect(spec.tone).toBe('blue');
    expect(spec.trend).toBeLessThanOrEqual(99);
    expect(spec.trend).toBeGreaterThanOrEqual(-99);
    expect((spec.spark ?? []).length).toBeLessThanOrEqual(8);
    // The result must satisfy the schema.
    expect(() => aiSpecSchema.parse(spec)).not.toThrow();
  });

  it('clamps list rows to ≤ 6 and labels/values to ≤ 8', () => {
    const list = normalizeSpec(
      {
        viz: 'list',
        rows: Array.from({ length: 12 }, (_, i) => ({ title: `Row ${i}` })),
      },
      'list',
    );
    expect(list.viz).toBe('list');
    expect((list.rows ?? []).length).toBeLessThanOrEqual(6);

    const bar = normalizeSpec(
      {
        viz: 'bar',
        labels: Array.from({ length: 12 }, (_, i) => `L${i}`),
        values: Array.from({ length: 12 }, (_, i) => i),
      },
      'bar',
    );
    expect((bar.labels ?? []).length).toBeLessThanOrEqual(8);
    expect((bar.values ?? []).length).toBeLessThanOrEqual(8);
    expect((bar.values ?? []).length).toBe((bar.labels ?? []).length);
  });

  it('falls back to a placeholder row when a list has no rows', () => {
    const list = normalizeSpec({ viz: 'list', rows: [] }, 'empty');
    expect(list.rows).toHaveLength(1);
    expect(list.rows?.[0]?.title).toBe('No results');
  });
});

describe('heuristicSpec', () => {
  it('honors a forced viz', () => {
    expect(heuristicSpec('anything', 'pie').viz).toBe('pie');
    expect(heuristicSpec('anything', 'list').viz).toBe('list');
  });

  it('picks a line chart for time-series prompts', () => {
    expect(heuristicSpec('document uploads over time', 'auto').viz).toBe('line');
  });

  it('picks a bar/pie for breakdown prompts', () => {
    expect(heuristicSpec('beneficiaries by office', 'auto').viz).toBe('bar');
    expect(heuristicSpec('forms by status distribution', 'auto').viz).toBe('pie');
  });

  it('always returns a schema-valid spec', () => {
    for (const p of ['rate of completion', 'recent uploads', 'cases by category']) {
      expect(() => aiSpecSchema.parse(generateHeuristicSpec(p, 'auto'))).not.toThrow();
    }
  });
});
