import { describe, it, expect } from 'vitest';
import { describeSpec } from './describe-spec';
import type { AutoLayoutColumn } from './auto-layout';
import type { LayoutSpec } from './layout-spec';

const columns: AutoLayoutColumn[] = [
  { key: 'mes', label: 'Mes', type: 'date' },
  { key: 'region', label: 'Región', type: 'text' },
  { key: 'total', label: 'Total', type: 'currency' },
];

describe('describeSpec', () => {
  it('summarizes blocks and derives data-driven reasons', () => {
    const spec: LayoutSpec = {
      title: 'T',
      blocks: [
        { type: 'kpiRow', items: [{ field: 'total', label: 'Total' }] },
        { type: 'chart', chartType: 'line', xField: 'mes', yField: 'total' },
        { type: 'table', columns: [{ field: 'region', header: 'Región' }, { field: 'total', header: 'Total' }], groupBy: 'region', showTotals: true },
      ],
    };
    const { summary, reasons } = describeSpec(spec, columns);

    expect(summary.find((s) => s.type === 'kpiRow')?.count).toBe(1);
    const table = summary.find((s) => s.type === 'table');
    expect(table?.groupBy).toBe('Región'); // resolved to the column label, not the key
    expect(table?.totals).toBe(true);

    const codes = reasons.map((r) => r.code);
    expect(codes).toContain('numeric-summary');
    expect(codes).toContain('date-trend'); // date x-axis → temporal trend
    expect(codes).toContain('category-grouped');
    expect(codes).toContain('totals');
  });

  it('flags a single-record detail layout', () => {
    const spec: LayoutSpec = { title: 'T', blocks: [{ type: 'fields', items: [{ field: 'region', label: 'Región' }] }] };
    const { reasons } = describeSpec(spec, columns);
    expect(reasons.map((r) => r.code)).toContain('detail-fields');
  });

  it('marks a chart-less, KPI-less table as a formal layout', () => {
    const spec: LayoutSpec = { title: 'T', blocks: [{ type: 'table', columns: [{ field: 'region', header: 'Región' }] }] };
    const { reasons } = describeSpec(spec, columns);
    expect(reasons.map((r) => r.code)).toContain('formal-table');
  });
});
