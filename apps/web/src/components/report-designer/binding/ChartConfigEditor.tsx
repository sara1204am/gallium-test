'use client';

// Report Designer — chart configuration editor (RD-2).
//
// Edits a `ChartElement`: chart type, bound data source, category column, the
// plotted value column series, and an optional title.

import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { MultiSelect } from 'primereact/multiselect';
import { InputText } from 'primereact/inputtext';

import type { ChartElement, ChartType } from '@ga10/shared';

import type { InspectorDataSource } from '../elements/types';
import { isCategoryChart } from '../elements/chart-data';

/** Props for {@link ChartConfigEditor}. */
export interface ChartConfigEditorProps {
  /** The chart element being edited. */
  element: ChartElement;
  /** Persist a partial change to the chart element. */
  onChange: (patch: Partial<ChartElement>) => void;
  /** Data sources available on the canvas. */
  dataSources: InspectorDataSource[];
}

const CHART_TYPES: readonly ChartType[] = [
  'bar',
  'line',
  'area',
  'pie',
  'donut',
] as const;

export function ChartConfigEditor({
  element,
  onChange,
  dataSources,
}: ChartConfigEditorProps): React.JSX.Element {
  const t = useTranslations();
  const tChart = useTranslations('reportDesigner.chart');

  const activeDs = dataSources.find((d) => d.id === element.dataSourceId);
  const allColumnOptions = (activeDs?.columns ?? []).map((c) => ({
    label: safeTranslate(t, c.label),
    value: c.key,
  }));
  // Value series must be numeric — only aggregatable columns plot well.
  const numericColumnOptions = (activeDs?.columns ?? [])
    .filter((c) => c.aggregatable)
    .map((c) => ({ label: safeTranslate(t, c.label), value: c.key }));

  const categoryOnly = isCategoryChart(element.chartType);

  return (
    <div className="ga10-rd-chart-config-editor flex flex-col gap-2">
      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor="rd-chart-type"
      >
        {tChart('chart_type')}
        <Dropdown
          inputId="rd-chart-type"
          value={element.chartType}
          options={CHART_TYPES.map((c) => ({
            label: tChart(`type_${c}`),
            value: c,
          }))}
          onChange={(e) => onChange({ chartType: e.value as ChartType })}
          className="w-full text-sm"
        />
      </label>

      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor="rd-chart-ds"
      >
        {tChart('data_source')}
        <Dropdown
          inputId="rd-chart-ds"
          value={element.dataSourceId}
          options={dataSources.map((d) => ({
            label: d.queryKey,
            value: d.id,
          }))}
          onChange={(e) =>
            // Changing source clears column refs — keys are source-specific.
            onChange({
              dataSourceId: e.value as string,
              categoryColumn: '',
              valueColumns: [],
            })
          }
          placeholder={tChart('data_source_placeholder')}
          className="w-full text-sm"
          emptyMessage={tChart('no_data_sources')}
        />
      </label>

      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor="rd-chart-category"
      >
        {tChart('category_column')}
        <Dropdown
          inputId="rd-chart-category"
          value={element.categoryColumn || null}
          options={allColumnOptions}
          onChange={(e) =>
            onChange({ categoryColumn: e.value as string })
          }
          placeholder={tChart('category_placeholder')}
          className="w-full text-sm"
        />
      </label>

      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor="rd-chart-values"
      >
        {categoryOnly ? tChart('value_column') : tChart('value_columns')}
        <MultiSelect
          inputId="rd-chart-values"
          value={element.valueColumns}
          options={numericColumnOptions}
          onChange={(e) => {
            const next = (e.value as string[]) ?? [];
            // Pie / donut plot a single series — keep only the last pick.
            onChange({
              valueColumns: categoryOnly ? next.slice(-1) : next,
            });
          }}
          placeholder={tChart('value_columns_placeholder')}
          className="w-full text-sm"
          display="chip"
          emptyMessage={tChart('no_numeric_columns')}
        />
      </label>
      {categoryOnly ? (
        <p className="text-[11px] text-gray-400">
          {tChart('single_series_hint')}
        </p>
      ) : null}

      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor="rd-chart-title"
      >
        {tChart('title')}
        <InputText
          id="rd-chart-title"
          value={element.title ?? ''}
          onChange={(e) =>
            onChange({ title: e.target.value || undefined })
          }
          placeholder={tChart('title_placeholder')}
          className="w-full text-sm"
        />
      </label>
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
