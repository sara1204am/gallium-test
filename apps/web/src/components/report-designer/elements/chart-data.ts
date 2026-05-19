// Report Designer — chart data + options builder (RD-2).
//
// Pure helpers that turn a `ChartElement` + its data-source rows into the
// `data` / `options` shapes PrimeReact `Chart` (Chart.js) consumes. SD-1:
// PrimeReact `Chart` is the chosen chart library. No React here.

import type { ChartType } from '@ga10/shared';

import type { ReportRow } from './types';

/** The Chart.js primitive type a {@link ChartType} maps to. */
export type ChartJsType = 'bar' | 'line' | 'pie' | 'doughnut';

/**
 * Map the canvas {@link ChartType} to a Chart.js primitive type.
 * `area` → a `line` chart with filled datasets; `donut` → `doughnut`.
 */
export function toChartJsType(type: ChartType): ChartJsType {
  switch (type) {
    case 'bar':
      return 'bar';
    case 'line':
    case 'area':
      return 'line';
    case 'pie':
      return 'pie';
    case 'donut':
      return 'doughnut';
    default: {
      const _never: never = type;
      return _never;
    }
  }
}

/** True for category-type charts (pie/donut) that plot a single series. */
export function isCategoryChart(type: ChartType): boolean {
  return type === 'pie' || type === 'donut';
}

/** A stable palette — deterministic so preview and PDF render identically. */
const PALETTE = [
  '#2563eb',
  '#16a34a',
  '#ea580c',
  '#9333ea',
  '#dc2626',
  '#0891b2',
  '#ca8a04',
  '#db2777',
] as const;

/** Pick a palette colour by index, wrapping around. */
export function paletteColor(index: number): string {
  return PALETTE[index % PALETTE.length] as string;
}

/** Coerce a cell value to a finite number, or `0`. */
function toNumber(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

/** A Chart.js dataset (the subset RD-2 produces). */
export interface ChartDataset {
  label: string;
  data: number[];
  backgroundColor: string | string[];
  borderColor: string | string[];
  fill: boolean;
  tension: number;
}

/** The Chart.js `data` object shape PrimeReact `Chart` consumes. */
export interface ChartData {
  labels: string[];
  datasets: ChartDataset[];
}

/** Inputs to {@link buildChartData} — the typed slice of a `ChartElement`. */
export interface ChartDataInput {
  chartType: ChartType;
  categoryColumn: string;
  valueColumns: string[];
  /** Resolved label for each value column (i18n already applied upstream). */
  seriesLabels: string[];
}

/**
 * Build the Chart.js `data` object from a chart element's config and rows.
 * Category charts (pie/donut) use only the first value column.
 */
export function buildChartData(
  input: ChartDataInput,
  rows: ReportRow[],
): ChartData {
  const labels = rows.map((r) => String(r[input.categoryColumn] ?? ''));
  const isCategory = isCategoryChart(input.chartType);
  const isArea = input.chartType === 'area';

  if (isCategory) {
    const col = input.valueColumns[0];
    const values = col ? rows.map((r) => toNumber(r[col])) : [];
    return {
      labels,
      datasets: [
        {
          label: input.seriesLabels[0] ?? col ?? '',
          data: values,
          backgroundColor: values.map((_, i) => paletteColor(i)),
          borderColor: values.map((_, i) => paletteColor(i)),
          fill: false,
          tension: 0,
        },
      ],
    };
  }

  const datasets: ChartDataset[] = input.valueColumns.map((col, i) => {
    const color = paletteColor(i);
    return {
      label: input.seriesLabels[i] ?? col,
      data: rows.map((r) => toNumber(r[col])),
      backgroundColor: color,
      borderColor: color,
      fill: isArea,
      tension: input.chartType === 'line' || isArea ? 0.3 : 0,
    };
  });

  return { labels, datasets };
}

/** Chart.js `options` — `unknown`-valued because the Chart.js option tree is
 *  deep; PrimeReact `Chart` accepts a plain object. */
export type ChartOptions = Record<string, unknown>;

/**
 * Build Chart.js `options`. Legend off for single-series category charts,
 * on otherwise; axes hidden for pie/donut.
 */
export function buildChartOptions(
  type: ChartType,
  multiSeries: boolean,
): ChartOptions {
  const isCategory = isCategoryChart(type);
  return {
    maintainAspectRatio: false,
    responsive: true,
    animation: false,
    plugins: {
      legend: {
        display: isCategory || multiSeries,
        position: 'bottom',
        labels: { boxWidth: 12, font: { size: 10 } },
      },
    },
    scales: isCategory
      ? {}
      : {
          x: { ticks: { font: { size: 10 } } },
          y: { beginAtZero: true, ticks: { font: { size: 10 } } },
        },
  };
}
