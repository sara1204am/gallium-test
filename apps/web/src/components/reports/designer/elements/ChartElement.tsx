'use client';
import React, { useEffect, useRef } from 'react';
import type { CanvasElement } from '@ga10/shared';
import type { ChartType, ChartData, ChartOptions } from 'chart.js';
import {
  Chart,
  CategoryScale, LinearScale, BarElement, LineElement, PointElement,
  ArcElement, RadarController, ScatterController,
  BarController, LineController, PieController, DoughnutController,
  Filler, Legend, Tooltip,
} from 'chart.js';

Chart.register(
  CategoryScale, LinearScale, BarElement, LineElement, PointElement,
  ArcElement, RadarController, ScatterController,
  BarController, LineController, PieController, DoughnutController,
  Filler, Legend, Tooltip,
);

const MOCK_LABELS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun'];
const MOCK_DATA   = [42, 58, 35, 73, 61, 89];
const PALETTE = [
  'rgba(99,102,241,0.8)', 'rgba(34,197,94,0.8)', 'rgba(251,146,60,0.8)',
  'rgba(239,68,68,0.8)',  'rgba(168,85,247,0.8)', 'rgba(20,184,166,0.8)',
];

interface ChartElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
}

type SupportedChartType = 'bar' | 'line' | 'pie' | 'doughnut' | 'radar' | 'scatter';

export const ChartElement = React.memo(function ChartElement({ element, mockData = {} }: ChartElementProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);

  const props = element.props as {
    chartType?: SupportedChartType;
    datasourceId?: string;
    xField?: string;
    yField?: string;
    legendPosition?: 'top' | 'bottom' | 'left' | 'right' | false;
    showLegend?: boolean;
    baseColor?: string;
  };

  const chartType: SupportedChartType = props.chartType ?? 'bar';
  const showLegend = props.showLegend !== false;
  const legendPosition = props.legendPosition ?? 'bottom';
  const baseColor = props.baseColor ?? PALETTE[0]!;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (chartRef.current) { chartRef.current.destroy(); chartRef.current = null; }

    // Use datasourceId to get the rows from mockData (which contains real data in Real mode)
    const rawRows = props.datasourceId ? (mockData[props.datasourceId] as Record<string, unknown>[]) : null;
    const rows = Array.isArray(rawRows) ? rawRows : null;

    let labels: string[];
    let values: number[];

    if (rows && props.xField && props.yField) {
      labels = rows.map((r) => String(r[props.xField!] ?? ''));
      values = rows.map((r) => Number(r[props.yField!] ?? 0));
    } else {
      labels = MOCK_LABELS;
      values = MOCK_DATA;
    }

    const isPie = chartType === 'pie' || chartType === 'doughnut';
    const data: ChartData = {
      labels,
      datasets: [{
        label: element.props['label'] as string ?? 'Serie',
        data: values,
        backgroundColor: isPie ? PALETTE : baseColor,
        borderColor: isPie ? PALETTE.map((c) => c.replace('0.8', '1')) : baseColor,
        borderWidth: 1,
        fill: chartType === 'line' && Boolean(element.props['fill']),
        tension: chartType === 'line' ? 0.4 : undefined,
      }],
    };

    const options: ChartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: showLegend, position: legendPosition || 'bottom' },
        tooltip: { enabled: true },
      },
      scales: isPie ? undefined : {
        x: { grid: { color: 'rgba(0,0,0,0.05)' } },
        y: { grid: { color: 'rgba(0,0,0,0.05)' } },
      },
      animation: { duration: 0 },
    };

    chartRef.current = new Chart(canvas, {
      type: chartType as ChartType,
      data,
      options,
    });

    return () => { chartRef.current?.destroy(); chartRef.current = null; };
  }, [chartType, element.props, mockData, props.datasourceId, props.xField, props.yField, showLegend, legendPosition, baseColor]);

  return (
    <div style={{ width: '100%', height: '100%', padding: 4, boxSizing: 'border-box' }}>
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />
    </div>
  );
});
