'use client';
import React, { useEffect, useRef } from 'react';
import { useTranslations, useMessages } from 'next-intl';
import { translateLabel, type CanvasElement } from '@ga10/shared';
import type { ChartType, ChartData, ChartOptions, LegendItem } from 'chart.js';
import {
  Chart,
  CategoryScale, LinearScale, RadialLinearScale,
  BarElement, LineElement, PointElement, ArcElement,
  RadarController, ScatterController,
  BarController, LineController, PieController, DoughnutController,
  Filler, Legend, Tooltip,
} from 'chart.js';

Chart.register(
  CategoryScale, LinearScale, RadialLinearScale,
  BarElement, LineElement, PointElement, ArcElement,
  RadarController, ScatterController,
  BarController, LineController, PieController, DoughnutController,
  Filler, Legend, Tooltip,
);

const MOCK_LABELS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun'];
const MOCK_DATA   = [42, 58, 35, 73, 61, 89];
const MOCK_SCATTER: { x: number; y: number }[] = [
  { x: 5, y: 20 }, { x: 15, y: 35 }, { x: 25, y: 18 },
  { x: 40, y: 55 }, { x: 50, y: 42 }, { x: 65, y: 70 },
];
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

export const ChartElement = React.memo(function ChartElement({ element, mode, mockData = {} }: ChartElementProps) {
  const t = useTranslations('reports.designer.elements');
  const messages = useMessages() as Record<string, unknown>;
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
    const isPieChart = chartType === 'pie' || chartType === 'doughnut';
    const isScatter  = chartType === 'scatter';
    const isRadar    = chartType === 'radar';

    let labels: string[] = [];
    // biome-ignore lint/suspicious/noExplicitAny: scatter uses {x,y} objects; other types use numbers
    let dataPoints: any[];

    if (isScatter) {
      // Scatter requires {x, y} numeric pairs — labels are not used
      if (rows && props.xField && props.yField) {
        dataPoints = rows.map((r) => ({
          x: Number(r[props.xField!] ?? 0),
          y: Number(r[props.yField!] ?? 0),
        }));
      } else {
        dataPoints = MOCK_SCATTER;
      }
    } else if (rows && props.xField) {
      if (isPieChart) {
        // Pie/doughnut: aggregate rows by xField — sum yField or count occurrences
        const grouped = new Map<string, number>();
        for (const r of rows) {
          const key = String(r[props.xField] ?? '?');
          const raw = props.yField ? Number(r[props.yField] ?? 0) : 1;
          grouped.set(key, (grouped.get(key) ?? 0) + (isNaN(raw) ? 1 : raw));
        }
        labels = [...grouped.keys()];
        dataPoints = [...grouped.values()];
      } else if (props.yField) {
        labels = rows.map((r) => String(r[props.xField!] ?? ''));
        dataPoints = rows.map((r) => Number(r[props.yField!] ?? 0));
      } else {
        labels = MOCK_LABELS;
        dataPoints = MOCK_DATA;
      }
    } else {
      labels = MOCK_LABELS;
      dataPoints = MOCK_DATA;
    }

    const isPie = isPieChart;
    // Resolve an authored series label as an i18n key in preview (no-op for normal
    // text); fall back to the default label when none is set.
    const rawLabel = element.props['label'] as string | undefined;
    const seriesLabel = mode === 'preview' ? translateLabel(rawLabel ?? '', messages) : rawLabel;
    const data: ChartData = {
      labels: isScatter ? undefined : labels,
      datasets: [{
        label: seriesLabel || t('chartSeriesLabel'),
        data: dataPoints,
        backgroundColor: isPie ? PALETTE : baseColor,
        borderColor: isPie ? PALETTE.map((c) => c.replace('0.8', '1')) : baseColor,
        borderWidth: 1,
        fill: chartType === 'line' && Boolean(element.props['fill']),
        tension: chartType === 'line' ? 0.4 : undefined,
        pointRadius: isScatter ? 4 : undefined,
      }],
    };

    const cartesianScales = { x: { grid: { color: 'rgba(0,0,0,0.05)' } }, y: { grid: { color: 'rgba(0,0,0,0.05)' } } };
    // Pie/doughnut: the default legend shows only the category name, so a reader
    // can't tell what value each colour represents. Show "label: value (pct%)".
    const pieLegendLabels = isPie
      ? {
          generateLabels: (chart: Chart): LegendItem[] => {
            const ds = chart.data.datasets[0];
            const values = (ds?.data as number[]) ?? [];
            const total = values.reduce((a, b) => a + (Number(b) || 0), 0) || 1;
            const bg = ds?.backgroundColor;
            return (chart.data.labels ?? []).map((label, i) => {
              const val = Number(values[i] ?? 0);
              const pct = Math.round((val / total) * 100);
              const color = Array.isArray(bg) ? (bg[i] as string) : (bg as string);
              return {
                text: `${String(label)}: ${val} (${pct}%)`,
                fillStyle: color,
                strokeStyle: color,
                lineWidth: 0,
                hidden: !chart.getDataVisibility(i),
                index: i,
              };
            });
          },
        }
      : undefined;
    const options: ChartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: showLegend, position: legendPosition || 'bottom', labels: pieLegendLabels },
        tooltip: { enabled: true },
      },
      scales: isPie ? undefined :
        isRadar  ? { r: { grid: { color: 'rgba(0,0,0,0.05)' } } } :
        isScatter ? { x: { type: 'linear' as const, grid: { color: 'rgba(0,0,0,0.05)' } }, y: { type: 'linear' as const, grid: { color: 'rgba(0,0,0,0.05)' } } } :
        cartesianScales,
      animation: { duration: 0 },
    };

    chartRef.current = new Chart(canvas, {
      type: chartType as ChartType,
      data,
      options,
    });

    return () => { chartRef.current?.destroy(); chartRef.current = null; };
  }, [chartType, element.props, mockData, props.datasourceId, props.xField, props.yField, showLegend, legendPosition, baseColor, mode, messages, t]);

  return (
    <div style={{ width: '100%', height: '100%', padding: 4, boxSizing: 'border-box' }}>
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />
    </div>
  );
});
