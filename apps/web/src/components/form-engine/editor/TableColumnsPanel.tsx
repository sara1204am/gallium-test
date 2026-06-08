'use client';

// Form Engine — Editor Columns tab (spec §6.3, "Columns" tab).
//
// Manage the form's user-defined `ColumnDef[]` ({ id, name, type,
// linkedFieldKeys }). An add row (name input + type dropdown + Add) plus a list
// of existing columns showing the type and bound-field count, with a delete
// action. Field↔column binding happens from the field detail's "Linked column"
// dropdown (Basics tab); deleting a column unlinks every bound field upstream in
// `useFormSchema`. Names are validated against reserved names + existing
// field/column keys (case-insensitive).

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { Button } from 'primereact/button';
import { isLeafField, type ColumnDef, type FieldElement } from '@ga10/shared';

/** Column names colliding with response fixed columns — case-insensitive. */
const RESERVED_COLUMN_NAMES: ReadonlySet<string> = new Set([
  'id',
  'createdat',
  'updatedat',
  'deletedat',
  'formid',
  'formdefinitionid',
  'userid',
  'submittedby',
  'submittedat',
  'ipaddress',
  'values',
]);

const COLUMN_TYPES: ColumnDef['type'][] = [
  'text',
  'number',
  'date',
  'boolean',
  'select',
];

export interface TableColumnsPanelProps {
  columns: ColumnDef[];
  schema: FieldElement[];
  readOnly: boolean;
  onAdd: (name: string, type: ColumnDef['type']) => void;
  onRemove: (id: string) => void;
}

export function TableColumnsPanel({
  columns,
  schema,
  readOnly,
  onAdd,
  onRemove,
}: TableColumnsPanelProps) {
  const t = useTranslations('formEngine.editor');
  const tCols = useTranslations('formEngine.editor.columns');
  const [name, setName] = useState('');
  const [type, setType] = useState<ColumnDef['type']>('text');

  const typeOptions = useMemo(
    () =>
      COLUMN_TYPES.map((value) => ({
        value,
        label: tCols(`typeOption.${value}`),
      })),
    [tCols],
  );

  const validateName = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return tCols('errors.empty');
    const lower = trimmed.toLowerCase();
    if (RESERVED_COLUMN_NAMES.has(lower)) return tCols('errors.reserved');
    for (const el of schema) {
      if (isLeafField(el) && el.key.toLowerCase() === lower) {
        return tCols('errors.reserved');
      }
    }
    if (columns.some((c) => c.name.toLowerCase() === lower)) {
      return tCols('errors.duplicate');
    }
    return null;
  };

  const error = name.trim() ? validateName(name) : null;

  const submit = () => {
    if (readOnly) return;
    if (validateName(name)) return;
    onAdd(name, type);
    setName('');
    setType('text');
  };

  return (
    <div className="fe-ed-columns">
      <div className="fe-ed-columns-add">
        <div className="fe-ed-columns-name">
          <label className="fe-ed-field-label" htmlFor="fe-ed-col-name">
            {tCols('nameLabel')}
          </label>
          <InputText
            id="fe-ed-col-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
            className={`w-full${error ? ' p-invalid' : ''}`}
            disabled={readOnly}
            aria-invalid={error != null || undefined}
          />
        </div>
        <div>
          <label className="fe-ed-field-label" htmlFor="fe-ed-col-type">
            {tCols('typeLabel')}
          </label>
          <Dropdown
            inputId="fe-ed-col-type"
            value={type}
            options={typeOptions}
            onChange={(e) => setType(e.value as ColumnDef['type'])}
            disabled={readOnly}
          />
        </div>
        <Button
          type="button"
          icon="pi pi-plus"
          label={tCols('addButton')}
          onClick={submit}
          disabled={readOnly || !name.trim() || error != null}
        />
      </div>
      {error && (
        <p className="fe-ed-field-hint" role="alert" style={{ color: '#dc2626' }}>
          {error}
        </p>
      )}

      {columns.length === 0 ? (
        <div className="fe-ed-empty">
          <i className="pi pi-table" aria-hidden />
          <span className="fe-ed-empty-text">{tCols('emptyList')}</span>
        </div>
      ) : (
        <div className="fe-ed-columns-list">
          {columns.map((col) => (
            <div className="fe-ed-column-row" key={col.id}>
              <i
                className="pi pi-table"
                aria-hidden
                style={{ color: 'var(--fe-ink-3)' }}
              />
              <span className="fe-ed-column-name">{col.name}</span>
              <span className="fe-ed-row-type-tag">
                {tCols(`typeOption.${col.type}`)}
              </span>
              <span className="fe-ed-column-bindings">
                {t('columnBindings', { count: col.linkedFieldKeys.length })}
              </span>
              <Button
                type="button"
                icon="pi pi-trash"
                rounded
                text
                severity="danger"
                size="small"
                disabled={readOnly}
                onClick={() => onRemove(col.id)}
                aria-label={tCols('delete')}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
