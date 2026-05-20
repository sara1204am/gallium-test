'use client';

// Report Designer — column picker (RD-2).
//
// Picks a data-source column for a `ColumnBinding`. Two cascading dropdowns:
// the data source, then one of that source's `ColumnMeta` columns. Driven
// entirely by the `InspectorDataSource[]` RD-1 assembles from the canvas +
// `runner.ts` column metadata (RD-3).

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';

import type { ColumnBinding } from '@ga10/shared';

import type { InspectorDataSource } from '../elements/types';

/** Props for {@link ColumnPicker}. */
export interface ColumnPickerProps {
  /** The current column binding, or `null` when nothing is picked. */
  value: ColumnBinding | null;
  /** Persist a new (or cleared) column binding. */
  onChange: (binding: ColumnBinding | null) => void;
  /** Data sources available on the canvas. */
  dataSources: InspectorDataSource[];
  /** Restrict the column list to aggregatable (numeric) columns. */
  numericOnly?: boolean;
  /** Optional id prefix for the rendered controls. */
  idPrefix?: string;
}

interface DataSourceOption {
  label: string;
  value: string;
}

interface ColumnOption {
  label: string;
  value: string;
  disabled: boolean;
}

export function ColumnPicker({
  value,
  onChange,
  dataSources,
  numericOnly = false,
  idPrefix = 'rd-column-picker',
}: ColumnPickerProps): React.JSX.Element {
  const t = useTranslations();
  const tBinding = useTranslations('reportDesigner.binding');

  const dsOptions: DataSourceOption[] = useMemo(
    () =>
      dataSources.map((ds) => ({
        label: ds.queryKey,
        value: ds.id,
      })),
    [dataSources],
  );

  const activeDsId = value?.dataSourceId ?? null;
  const activeDs = dataSources.find((ds) => ds.id === activeDsId) ?? null;

  const columnOptions: ColumnOption[] = useMemo(() => {
    if (!activeDs) return [];
    return activeDs.columns.map((col) => ({
      label: safeTranslate(t, col.label),
      value: col.key,
      disabled: numericOnly ? !col.aggregatable : false,
    }));
  }, [activeDs, numericOnly, t]);

  function handleDataSourceChange(dsId: string): void {
    // Switching data source clears the column — its keys are source-specific.
    onChange({ dataSourceId: dsId, column: '' });
  }

  function handleColumnChange(column: string): void {
    if (!activeDsId) return;
    onChange({ dataSourceId: activeDsId, column });
  }

  return (
    <div className="ga10-rd-column-picker flex flex-col gap-2">
      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor={`${idPrefix}-ds`}
      >
        {tBinding('data_source')}
        <Dropdown
          inputId={`${idPrefix}-ds`}
          value={activeDsId}
          options={dsOptions}
          onChange={(e) => handleDataSourceChange(e.value as string)}
          placeholder={tBinding('data_source_placeholder')}
          className="w-full text-sm"
          emptyMessage={tBinding('no_data_sources')}
        />
      </label>

      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor={`${idPrefix}-col`}
      >
        {tBinding('column')}
        <Dropdown
          inputId={`${idPrefix}-col`}
          value={value?.column || null}
          options={columnOptions}
          optionDisabled="disabled"
          onChange={(e) => handleColumnChange(e.value as string)}
          placeholder={tBinding('column_placeholder')}
          className="w-full text-sm"
          disabled={!activeDs}
          emptyMessage={tBinding('no_columns')}
        />
      </label>

      {numericOnly ? (
        <p className="text-[11px] text-gray-400">
          {tBinding('numeric_only_hint')}
        </p>
      ) : null}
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
