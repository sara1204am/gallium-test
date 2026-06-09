'use client';

// Dashboard Builder — chart renderer (port of the prototype `ChartWidget` +
// `CustomChart`). Uses PrimeReact `Chart` (Chart.js) for bar / pie / line from
// a resolved `ChartData` payload. PrimeReact's Chart owns the
// create/update/destroy lifecycle, so no manual canvas guarding is needed.
//
// The 6-color palette and per-kind styling are ported verbatim from the
// prototype (`--c1..--c6`). A pie renders as a doughnut (cutout 62%), matching
// the prototype.

import { useMemo } from 'react';
import { Chart as PrimeChart } from 'primereact/chart';
import { Chart as ChartJS, registerables } from 'chart.js';

import type { ChartData, WidgetChartType, WidgetTone } from '@ga10/shared';

import { toneFg } from './widget-shared';

// Register Chart.js controllers/elements/scales once (idempotent — Chart.js
// dedupes). Without this the PrimeReact canvas renders blank.
ChartJS.register(...registerables);

/** Prototype 6-color palette (`--c1..--c6`). */
const PALETTE = ['#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'];

const AXIS_TICK_FONT = { size: 11, family: 'Inter' } as const;

export interface ChartWidgetProps {
  data: ChartData;
  /** Accent for line/bar charts (AI custom widgets pass their tone). */
  accentTone?: WidgetTone;
}

function hexToRgb(hex: string): string {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '#3b82f6');
  return m
    ? [
        Number.parseInt(m[1] ?? 'ff', 16),
        Number.parseInt(m[2] ?? 'ff', 16),
        Number.parseInt(m[3] ?? 'ff', 16),
      ].join(',')
    : '59,130,246';
}

function buildConfig(
  kind: WidgetChartType,
  data: ChartData,
  accent: string,
): { type: string; data: object; options: object } {
  const baseOpts = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false as const,
    plugins: {
      legend: {
        display: kind === 'pie',
        position: 'bottom' as const,
        labels: {
          boxWidth: 10,
          boxHeight: 10,
          padding: 12,
          font: AXIS_TICK_FONT,
          color: '#6b7280',
        },
      },
    },
  };
  const axes = {
    scales: {
      x: { grid: { display: false }, ticks: { font: AXIS_TICK_FONT, color: '#6b7280' } },
      y: {
        beginAtZero: true,
        grid: { color: '#f1f5f9' },
        ticks: { font: AXIS_TICK_FONT, color: '#9ca3af' },
      },
    },
  };

  if (kind === 'pie') {
    return {
      type: 'doughnut',
      data: {
        labels: data.labels,
        datasets: [
          { data: data.values, backgroundColor: PALETTE, borderWidth: 2, borderColor: '#fff' },
        ],
      },
      options: { ...baseOpts, cutout: '62%' },
    };
  }
  if (kind === 'line') {
    const rgb = hexToRgb(accent);
    return {
      type: 'line',
      data: {
        labels: data.labels,
        datasets: [
          {
            data: data.values,
            borderColor: accent,
            backgroundColor: `rgba(${rgb},0.12)`,
            fill: true,
            tension: 0.38,
            borderWidth: 2.5,
            pointRadius: 3,
            pointBackgroundColor: accent,
            pointBorderColor: '#fff',
            pointBorderWidth: 1.5,
          },
        ],
      },
      options: { ...baseOpts, ...axes },
    };
  }
  // bar
  return {
    type: 'bar',
    data: {
      labels: data.labels,
      datasets: [{ data: data.values, backgroundColor: accent, borderRadius: 6, maxBarThickness: 46 }],
    },
    options: { ...baseOpts, ...axes },
  };
}

export function ChartWidget({ data, accentTone }: ChartWidgetProps): React.JSX.Element {
  const kind = data.chartType;
  const accent = kind === 'bar' && !accentTone ? '#3b82f6' : toneFg(accentTone ?? 'blue');

  const cfg = useMemo(() => buildConfig(kind, data, accent), [kind, data, accent]);

  return (
    <div className="wchart" style={{ height: kind === 'line' ? 200 : 180 }}>
      <PrimeChart type={cfg.type} data={cfg.data} options={cfg.options} />
    </div>
  );
}
