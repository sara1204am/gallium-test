'use client';

import { useTranslations } from 'next-intl';
import type { BrowserColumn, Row } from '../types';
import { cl } from '../styles';

// ─── Cell renderer (handles inline editing) ───────────────────────────────────

export interface CellContentProps<R extends Row> {
  row: R;
  col: BrowserColumn<R>;
  rowId: string;
  editingCell: { rowId: string; field: string } | null;
  editValue: string;
  setEditValue: (v: string) => void;
  onStartEdit: (rowId: string, field: string, value: unknown) => void;
  onCommitEdit: (rowId: string, field: string) => Promise<void>;
  onCancelEdit: () => void;
  hasOnUpdate: boolean;
}

export function CellContent<R extends Row>({
  row,
  col,
  rowId,
  editingCell,
  editValue,
  setEditValue,
  onStartEdit,
  onCommitEdit,
  onCancelEdit,
  hasOnUpdate,
}: CellContentProps<R>) {
  const tCell = useTranslations('dataBrowser');
  const isEditing = editingCell?.rowId === rowId && editingCell?.field === col.key;

  if (isEditing) {
    if (col.editType === 'select' && col.editOptions) {
      return (
        <select
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={() => void onCommitEdit(rowId, col.key)}
          // biome-ignore lint/a11y/noAutofocus: needed for inline editing UX
          autoFocus
          className={cl.editSelect}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              onCancelEdit();
            }
          }}
        >
          {col.editOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    }
    return (
      <input
        type={col.editType === 'number' ? 'number' : 'text'}
        value={editValue}
        onChange={(e) => setEditValue(e.target.value)}
        onBlur={() => void onCommitEdit(rowId, col.key)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void onCommitEdit(rowId, col.key);
          if (e.key === 'Escape') {
            onCancelEdit();
          }
          e.stopPropagation();
        }}
        // biome-ignore lint/a11y/noAutofocus: needed for inline editing UX
        autoFocus
        className={cl.editInput}
        onClick={(e) => e.stopPropagation()}
      />
    );
  }

  const content = col.render ? col.render(row[col.key], row) : String(row[col.key] ?? '—');

  if (col.editable && hasOnUpdate) {
    return (
      <button
        type="button"
        className={cl.editableCell}
        title={tCell('clickToEdit')}
        onClick={(e) => {
          e.stopPropagation();
          onStartEdit(rowId, col.key, row[col.key]);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'F2') {
            e.preventDefault();
            e.stopPropagation();
            onStartEdit(rowId, col.key, row[col.key]);
          }
        }}
      >
        {content}
      </button>
    );
  }

  return <>{content}</>;
}
