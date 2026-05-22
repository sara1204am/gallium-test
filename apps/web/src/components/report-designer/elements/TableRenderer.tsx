'use client';

// Report Designer — Table / data-grid element renderer (RD-2).
//
// Renders a `TableElement` (`type: 'table'`) as a PrimeReact `DataTable`: a
// header row plus one repeating row per data-source row. Columns are mapped
// from `TableColumn` to the source columns; headers are i18n keys.

import { useTranslations } from 'next-intl';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';

import type { TableRendererProps, ReportRow } from './types';
import { elementStyleToCss } from './style';
import {
  defaultFormatForDataType,
  formatValue,
  type FormatHint,
} from './format';

export function TableRenderer({
  element,
  data,
  mode = 'design',
}: TableRendererProps): React.JSX.Element {
  const t = useTranslations();
  const tDesigner = useTranslations('reportDesigner.elements');

  const rows = data.rowsByDataSource[element.dataSourceId] ?? [];
  const columnMeta = data.columnsByDataSource[element.dataSourceId] ?? [];

  // Build a per-column formatter from the data source's column metadata.
  const hintByColumn = new Map<string, FormatHint>();
  for (const c of columnMeta) {
    hintByColumn.set(c.key, defaultFormatForDataType(c.dataType));
  }

  const hasColumns = element.columns.length > 0;

  if (!hasColumns) {
    return (
      <div
        data-testid="rd-table"
        data-element-type="table"
        className="ga10-rd-table flex h-full w-full items-center justify-center rounded border border-dashed border-gray-300 bg-gray-50 text-xs text-gray-400"
        style={elementStyleToCss(element.style)}
      >
        {tDesigner('table_no_columns')}
      </div>
    );
  }

  return (
    <div
      data-testid="rd-table"
      data-element-type="table"
      className="ga10-rd-table h-full w-full overflow-hidden"
      style={elementStyleToCss(element.style)}
    >
      <DataTable
        value={rows}
        size="small"
        scrollable
        scrollHeight="flex"
        emptyMessage={
          mode === 'design'
            ? tDesigner('table_sample_empty')
            : tDesigner('table_empty')
        }
        className="text-xs"
        dataKey={undefined}
      >
        {element.columns.map((col, idx) => (
          <Column
            // Table columns are user-ordered and may legitimately repeat the
            // same source column; index keeps the key stable for the render.
            // biome-ignore lint/suspicious/noArrayIndexKey: table columns have no stable id; column+index is the canonical identity
            key={`${col.column}-${idx}`}
            field={col.column}
            header={safeTranslate(t, col.header)}
            style={{
              width: col.width ? `${col.width}px` : undefined,
              textAlign: col.align ?? 'left',
            }}
            body={(row: ReportRow) =>
              formatValue(row[col.column], hintByColumn.get(col.column))
            }
          />
        ))}
      </DataTable>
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
