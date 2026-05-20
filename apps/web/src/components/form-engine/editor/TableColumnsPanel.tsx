'use client';

// Form Engine editor — table-columns panel (left-pane "Columns" tab).
//
// GA10 TASK 3 (Form Builder Table Column Management). Renders the list of
// user-defined `TableColumnDef`s for a workbench form: an add row, inline
// rename + type-change controls per column, and a delete action. All
// validating mutations are delegated to `useTableColumns`; this component
// is the UX layer (forms, errors, ConfirmDialog gating).
//
// Wiring contract (Agent I owns FormEngineEditor.tsx):
//   - `columns` + `onColumnsChange` round-trip through `useFormSchema`'s
//     columns slot (extended minimally by Agent I).
//   - `onUnlinkFields(keys)` is called when a column-delete is confirmed
//     and the host must cascade-clear `LeafField.linkedColumnKey` on the
//     listed fields via `useFormSchema.updateElement`.
//   - `notify` proxies to the editor-level PrimeReact `Toast` ref.

import { useMemo, useState } from 'react';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { Message } from 'primereact/message';
import { useTranslations } from 'next-intl';
import { isLeafField, type ColumnType, type FieldElement, type TableColumnDef } from '@ga10/shared';
import {
  ColumnTypeChangeWarning,
  type ColumnWarningIntent,
} from './column-detail/ColumnTypeChangeWarning';
import {
  useTableColumns,
  type AffectedField,
} from './hooks/useTableColumns';

const COLUMN_TYPES: ColumnType[] = ['text', 'number', 'date', 'boolean', 'select'];

interface TableColumnsPanelProps {
  columns: TableColumnDef[];
  fields: FieldElement[];
  onColumnsChange: (next: TableColumnDef[]) => void;
  /**
   * Called by the panel to cascade-clear `linkedColumnKey` on any leaf
   * fields that were bound to a removed column. Supplied by the editor
   * (it owns the field-state authority via `useFormSchema`).
   */
  onUnlinkFields?: (fieldKeys: string[]) => void;
  notify?: (
    severity: 'success' | 'info' | 'warn' | 'error',
    summary: string,
    detail?: string,
  ) => void;
}

/** Local UI state for the impact-warning ConfirmDialog. */
type PendingAction =
  | { kind: 'type-change'; columnId: string; nextType: ColumnType; affected: AffectedField[] }
  | { kind: 'delete'; columnId: string; affected: AffectedField[] };

export function TableColumnsPanel({
  columns,
  fields,
  onColumnsChange,
  onUnlinkFields,
  notify,
}: TableColumnsPanelProps) {
  const t = useTranslations('formEngine.editor.columns');
  const { addColumn, renameColumn, changeColumnType, removeColumn, validateName } =
    useTableColumns({ columns, fields, onColumnsChange, notify });

  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<ColumnType>('text');
  const [addError, setAddError] = useState<'empty' | 'reserved' | 'duplicate' | null>(
    null,
  );
  const [renameDraft, setRenameDraft] = useState<Record<string, string>>({});
  const [renameError, setRenameError] = useState<
    Record<string, 'empty' | 'reserved' | 'duplicate' | null>
  >({});
  const [pending, setPending] = useState<PendingAction | null>(null);

  const typeOptions = useMemo(
    () =>
      COLUMN_TYPES.map((value) => ({
        value,
        label: t(`typeOption.${value}`),
      })),
    [t],
  );

  const errorMessage = (code: 'empty' | 'reserved' | 'duplicate') =>
    t(`errors.${code}`);

  const handleAdd = () => {
    const res = addColumn(newName, newType);
    if (!res.ok) {
      setAddError(res.error);
      return;
    }
    setNewName('');
    setNewType('text');
    setAddError(null);
  };

  const handleRenameCommit = (column: TableColumnDef) => {
    const draft = renameDraft[column.id] ?? column.name;
    const res = renameColumn(column.id, draft);
    if (!res.ok) {
      setRenameError((prev) => ({ ...prev, [column.id]: res.error }));
      return;
    }
    setRenameError((prev) => ({ ...prev, [column.id]: null }));
    setRenameDraft((prev) => {
      const next = { ...prev };
      delete next[column.id];
      return next;
    });
  };

  const resolveAffected = (linkedFieldKeys: readonly string[]): AffectedField[] =>
    linkedFieldKeys.map((key) => {
      const field = fields.find((el) => isLeafField(el) && el.key === key);
      const label =
        field && isLeafField(field) ? field.label || field.key : key;
      return { key, label };
    });

  const handleTypeChange = (column: TableColumnDef, nextType: ColumnType) => {
    if (nextType === column.type) return;
    const affected = resolveAffected(column.linkedFieldKeys);
    if (affected.length === 0) {
      changeColumnType(column.id, nextType);
      return;
    }
    setPending({ kind: 'type-change', columnId: column.id, nextType, affected });
  };

  const handleDelete = (column: TableColumnDef) => {
    if (column.linkedFieldKeys.length === 0) {
      removeColumn(column.id);
      return;
    }
    const affected = resolveAffected(column.linkedFieldKeys);
    setPending({ kind: 'delete', columnId: column.id, affected });
  };

  const confirmPending = () => {
    if (!pending) return;
    if (pending.kind === 'type-change') {
      changeColumnType(pending.columnId, pending.nextType);
    } else {
      const res = removeColumn(pending.columnId);
      if (onUnlinkFields && res.affectedFields.length > 0) {
        onUnlinkFields(res.affectedFields.map((f) => f.key));
      }
    }
    setPending(null);
  };

  const cancelPending = () => setPending(null);

  return (
    <section
      className="flex flex-col gap-3"
      aria-label={t('title')}
      data-testid="fe-columns-panel"
    >
      <h2 className="m-0 text-base font-semibold">{t('title')}</h2>

      <div className="flex flex-col gap-2 rounded border border-[var(--color-border)] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <InputText
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
              if (addError) setAddError(validateName(e.target.value));
            }}
            placeholder={t('nameLabel')}
            aria-label={t('nameLabel')}
            className="flex-1 min-w-[10rem]"
            invalid={!!addError}
          />
          <Dropdown
            value={newType}
            options={typeOptions}
            onChange={(e) => setNewType(e.value as ColumnType)}
            aria-label={t('typeLabel')}
            className="min-w-[8rem]"
          />
          <Button
            type="button"
            icon="pi pi-plus"
            label={t('addButton')}
            size="small"
            onClick={handleAdd}
          />
        </div>
        {addError && (
          <Message severity="error" text={errorMessage(addError)} />
        )}
      </div>

      {columns.length === 0 ? (
        <p className="m-0 px-2 py-4 text-center text-sm opacity-60">
          {t('emptyList')}
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {columns.map((column) => {
            const draft = renameDraft[column.id] ?? column.name;
            const err = renameError[column.id] ?? null;
            return (
              <li
                key={column.id}
                className="flex flex-col gap-1 rounded border border-[var(--color-border)] p-2"
                data-testid={`fe-column-row-${column.id}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <InputText
                    value={draft}
                    onChange={(e) =>
                      setRenameDraft((prev) => ({
                        ...prev,
                        [column.id]: e.target.value,
                      }))
                    }
                    onBlur={() => handleRenameCommit(column)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleRenameCommit(column);
                      }
                    }}
                    aria-label={t('nameLabel')}
                    className="flex-1 min-w-[10rem]"
                    invalid={!!err}
                  />
                  <Dropdown
                    value={column.type}
                    options={typeOptions}
                    onChange={(e) =>
                      handleTypeChange(column, e.value as ColumnType)
                    }
                    aria-label={t('typeLabel')}
                    className="min-w-[8rem]"
                  />
                  <Button
                    type="button"
                    icon="pi pi-trash"
                    severity="danger"
                    text
                    aria-label={t('delete')}
                    onClick={() => handleDelete(column)}
                  />
                </div>
                {err && <Message severity="error" text={errorMessage(err)} />}
              </li>
            );
          })}
        </ul>
      )}

      <ColumnTypeChangeWarning
        visible={pending !== null}
        intent={(pending?.kind ?? 'type-change') as ColumnWarningIntent}
        affectedFields={pending?.affected ?? []}
        onConfirm={confirmPending}
        onCancel={cancelPending}
      />
    </section>
  );
}
