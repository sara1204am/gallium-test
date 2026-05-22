'use client';

// Report Designer — table columns editor (RD-2).
//
// Edits a `TableElement`: its bound data source and the ordered list of
// `TableColumn`s. Each column maps a data-source column key to a header
// (i18n key), an optional width, and an alignment. Columns can be added,
// removed, and reordered.

import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { InputNumber } from 'primereact/inputnumber';
import { Button } from 'primereact/button';

import type { TableColumn, TableElement, TextAlign } from '@ga10/shared';

import type { InspectorDataSource } from '../elements/types';

/** Props for {@link TableColumnsEditor}. */
export interface TableColumnsEditorProps {
  /** The table element being edited. */
  element: TableElement;
  /** Persist a partial change to the table element. */
  onChange: (patch: Partial<TableElement>) => void;
  /** Data sources available on the canvas. */
  dataSources: InspectorDataSource[];
}

const TEXT_ALIGNS: readonly TextAlign[] = [
  'left',
  'center',
  'right',
] as const;

export function TableColumnsEditor({
  element,
  onChange,
  dataSources,
}: TableColumnsEditorProps): React.JSX.Element {
  const t = useTranslations();
  const tTable = useTranslations('reportDesigner.table');

  const activeDs = dataSources.find((d) => d.id === element.dataSourceId);
  const columnKeyOptions = (activeDs?.columns ?? []).map((c) => ({
    label: safeTranslate(t, c.label),
    value: c.key,
  }));

  function setColumns(columns: TableColumn[]): void {
    onChange({ columns });
  }

  function updateColumn(index: number, patch: Partial<TableColumn>): void {
    setColumns(
      element.columns.map((c, i) => (i === index ? { ...c, ...patch } : c)),
    );
  }

  function addColumn(): void {
    const firstCol = activeDs?.columns[0];
    setColumns([
      ...element.columns,
      {
        column: firstCol?.key ?? '',
        header: firstCol?.label ?? '',
      },
    ]);
  }

  function removeColumn(index: number): void {
    setColumns(element.columns.filter((_, i) => i !== index));
  }

  function moveColumn(index: number, dir: -1 | 1): void {
    const next = index + dir;
    if (next < 0 || next >= element.columns.length) return;
    const reordered = [...element.columns];
    const [moved] = reordered.splice(index, 1);
    if (moved) reordered.splice(next, 0, moved);
    setColumns(reordered);
  }

  return (
    <div className="ga10-rd-table-columns-editor flex flex-col gap-3">
      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor="rd-table-ds"
      >
        {tTable('data_source')}
        <Dropdown
          inputId="rd-table-ds"
          value={element.dataSourceId}
          options={dataSources.map((d) => ({
            label: d.queryKey,
            value: d.id,
          }))}
          onChange={(e) =>
            // Changing data source clears columns — keys are source-specific.
            onChange({ dataSourceId: e.value as string, columns: [] })
          }
          placeholder={tTable('data_source_placeholder')}
          className="w-full text-sm"
          emptyMessage={tTable('no_data_sources')}
        />
      </label>

      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">
          {tTable('columns')}
        </span>
        <Button
          type="button"
          label={tTable('add_column')}
          icon="pi pi-plus"
          size="small"
          text
          onClick={addColumn}
          disabled={!activeDs}
        />
      </div>

      {element.columns.length === 0 ? (
        <p className="rounded border border-dashed border-gray-300 bg-gray-50 px-3 py-2 text-center text-xs text-gray-400">
          {tTable('no_columns')}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {element.columns.map((col, index) => (
            <li
              // Columns are reorderable + may repeat a source key, so the
              // array index is the stable identity here.
              // biome-ignore lint/suspicious/noArrayIndexKey: table columns have no stable id; index is the canonical identity
              key={index}
              className="flex flex-col gap-1 rounded border border-gray-200 bg-white p-2"
            >
              <div className="flex items-center gap-1">
                <Dropdown
                  value={col.column || null}
                  options={columnKeyOptions}
                  onChange={(e) =>
                    updateColumn(index, { column: e.value as string })
                  }
                  placeholder={tTable('column_placeholder')}
                  className="flex-1 text-sm"
                  aria-label={tTable('column_key')}
                />
                <Button
                  type="button"
                  icon="pi pi-arrow-up"
                  size="small"
                  text
                  onClick={() => moveColumn(index, -1)}
                  disabled={index === 0}
                  aria-label={tTable('move_up')}
                />
                <Button
                  type="button"
                  icon="pi pi-arrow-down"
                  size="small"
                  text
                  onClick={() => moveColumn(index, 1)}
                  disabled={index === element.columns.length - 1}
                  aria-label={tTable('move_down')}
                />
                <Button
                  type="button"
                  icon="pi pi-trash"
                  size="small"
                  text
                  severity="danger"
                  onClick={() => removeColumn(index)}
                  aria-label={tTable('remove_column')}
                />
              </div>
              <div className="grid grid-cols-3 gap-1">
                <InputText
                  value={col.header}
                  onChange={(e) =>
                    updateColumn(index, { header: e.target.value })
                  }
                  placeholder={tTable('header_placeholder')}
                  className="col-span-3 text-sm"
                  aria-label={tTable('header')}
                />
                <InputNumber
                  value={col.width ?? null}
                  onValueChange={(e) =>
                    updateColumn(index, { width: e.value ?? undefined })
                  }
                  placeholder={tTable('width')}
                  suffix=" px"
                  min={20}
                  className="col-span-2 text-sm"
                />
                <Dropdown
                  value={col.align ?? 'left'}
                  options={TEXT_ALIGNS.map((a) => ({
                    label: tTable(`align_${a}`),
                    value: a,
                  }))}
                  onChange={(e) =>
                    updateColumn(index, { align: e.value as TextAlign })
                  }
                  className="text-sm"
                  aria-label={tTable('align')}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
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
