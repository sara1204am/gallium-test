import { describe, expect, it } from 'vitest';

import {
  buildChartData,
  buildChartOptions,
  isCategoryChart,
  paletteColor,
  toChartJsType,
} from '../chart-data';
import type { ReportRow } from '../types';

const ROWS: ReportRow[] = [
  { office: 'HQ', amount: 1000, count: 3 },
  { office: 'Field', amount: 500, count: 1 },
];

describe('toChartJsType', () => {
  it('maps canvas chart types to Chart.js primitives', () => {
    expect(toChartJsType('bar')).toBe('bar');
    expect(toChartJsType('line')).toBe('line');
    expect(toChartJsType('area')).toBe('line');
    expect(toChartJsType('pie')).toBe('pie');
    expect(toChartJsType('donut')).toBe('doughnut');
  });
});

describe('isCategoryChart', () => {
  it('is true only for pie and donut', () => {
    expect(isCategoryChart('pie')).toBe(true);
    expect(isCategoryChart('donut')).toBe(true);
    expect(isCategoryChart('bar')).toBe(false);
    expect(isCategoryChart('line')).toBe(false);
  });
});

describe('paletteColor', () => {
  it('wraps around the palette', () => {
    expect(paletteColor(0)).toBe(paletteColor(8));
    expect(typeof paletteColor(3)).toBe('string');
  });
});

describe('buildChartData', () => {
  it('builds labels from the category column', () => {
    const data = buildChartData(
      {
        chartType: 'bar',
        categoryColumn: 'office',
        valueColumns: ['amount'],
        seriesLabels: ['Amount'],
      },
      ROWS,
    );
    expect(data.labels).toEqual(['HQ', 'Field']);
  });

  it('builds one dataset per value column for a bar chart', () => {
    const data = buildChartData(
      {
        chartType: 'bar',
        categoryColumn: 'office',
        valueColumns: ['amount', 'count'],
        seriesLabels: ['Amount', 'Count'],
      },
      ROWS,
    );
    expect(data.datasets).toHaveLength(2);
    expect(data.datasets[0]?.data).toEqual([1000, 500]);
    expect(data.datasets[1]?.data).toEqual([3, 1]);
  });

  it('uses only the first value column for a pie chart', () => {
    const data = buildChartData(
      {
        chartType: 'pie',
        categoryColumn: 'office',
        valueColumns: ['amount'],
        seriesLabels: ['Amount'],
      },
      ROWS,
    );
    expect(data.datasets).toHaveLength(1);
    expect(Array.isArray(data.datasets[0]?.backgroundColor)).toBe(true);
  });

  it('fills datasets for an area chart', () => {
    const data = buildChartData(
      {
        chartType: 'area',
        categoryColumn: 'office',
        valueColumns: ['amount'],
        seriesLabels: ['Amount'],
      },
      ROWS,
    );
    expect(data.datasets[0]?.fill).toBe(true);
  });

  it('coerces non-numeric cells to zero', () => {
    const data = buildChartData(
      {
        chartType: 'bar',
        categoryColumn: 'office',
        valueColumns: ['amount'],
        seriesLabels: ['Amount'],
      },
      [{ office: 'X', amount: 'not-a-number' }],
    );
    expect(data.datasets[0]?.data).toEqual([0]);
  });
});

describe('buildChartOptions', () => {
  it('hides axes for a category chart', () => {
    const opts = buildChartOptions('pie', false);
    expect(opts.scales).toEqual({});
  });

  it('configures axes for a bar chart', () => {
    const opts = buildChartOptions('bar', true);
    expect(opts.scales).toBeDefined();
    expect(opts.scales).not.toEqual({});
  });
});
