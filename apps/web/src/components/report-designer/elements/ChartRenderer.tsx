'use client';

// Report Designer — Chart element renderer (RD-2).
//
// Renders a `ChartElement` (`type: 'chart'`) with PrimeReact `Chart`
// (Chart.js, SD-1): bar / line / area / pie / donut. `categoryColumn` supplies
// the axis labels, `valueColumns` supply the plotted series.
//
// PrimeReact `Chart` requires the matching Chart.js controllers/elements to be
// registered. We register the full chart set once on module load.

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Chart as PrimeChart } from 'primereact/chart';
import { Chart as ChartJS, registerables } from 'chart.js';

import type { ChartRendererProps } from './types';
import { elementStyleToCss } from './style';
import {
  buildChartData,
  buildChartOptions,
  toChartJsType,
} from './chart-data';

// Register Chart.js controllers/elements/scales once. PrimeReact's `Chart`
// renders against the global Chart.js instance; without registration the
// canvas stays blank. Idempotent — Chart.js dedupes.
ChartJS.register(...registerables);

export function ChartRenderer({
  element,
  data,
  mode = 'design',
}: ChartRendererProps): React.JSX.Element {
  const t = useTranslations();
  const tDesigner = useTranslations('reportDesigner.elements');

  const rows = data.rowsByDataSource[element.dataSourceId] ?? [];
  const columnMeta = data.columnsByDataSource[element.dataSourceId] ?? [];

  // Resolve a human label per value column from the column metadata.
  const seriesLabels = useMemo(
    () =>
      element.valueColumns.map((key) => {
        const meta = columnMeta.find((c) => c.key === key);
        if (!meta) return key;
        try {
          return typeof t.has === 'function' && t.has(meta.label) ? t(meta.label) : meta.label;
        } catch {
          return meta.label;
        }
      }),
    [element.valueColumns, columnMeta, t],
  );

  const chartData = useMemo(
    () =>
      buildChartData(
        {
          chartType: element.chartType,
          categoryColumn: element.categoryColumn,
          valueColumns: element.valueColumns,
          seriesLabels,
        },
        rows,
      ),
    [
      element.chartType,
      element.categoryColumn,
      element.valueColumns,
      seriesLabels,
      rows,
    ],
  );

  const chartOptions = useMemo(
    () => buildChartOptions(element.chartType, element.valueColumns.length > 1),
    [element.chartType, element.valueColumns.length],
  );

  const title = element.title
    ? safeTranslate(t, element.title)
    : undefined;

  const hasData = rows.length > 0 && element.valueColumns.length > 0;

  return (
    <div
      data-testid="rd-chart"
      data-element-type="chart"
      data-chart-type={element.chartType}
      className="ga10-rd-chart flex h-full w-full flex-col overflow-hidden"
      style={elementStyleToCss(element.style)}
    >
      {title ? (
        <div className="mb-1 text-center text-xs font-semibold text-gray-700">
          {title}
        </div>
      ) : null}
      <div className="min-h-0 flex-1">
        {hasData ? (
          <PrimeChart
            type={toChartJsType(element.chartType)}
            data={chartData}
            options={chartOptions}
            className="h-full w-full"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center rounded border border-dashed border-gray-300 bg-gray-50 text-xs text-gray-400">
            {mode === 'design'
              ? tDesigner('chart_unbound')
              : tDesigner('chart_empty')}
          </div>
        )}
      </div>
    </div>
  );
}

/** Translate a key, returning the key itself if next-intl cannot resolve it. */
function safeTranslate(
  t: ReturnType<typeof useTranslations>,
  key: string,
): string {
  if (!key) return '';
  try {
    return typeof t.has === 'function' && t.has(key) ? t(key) : key;
  } catch {
    return key;
  }
}
