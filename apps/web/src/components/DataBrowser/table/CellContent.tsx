'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import type { BrowserColumn, Row } from '../types';
import { cl } from '../styles';

// ─── Cell renderer (handles inline editing) ───────────────────────────────────
//
// Editing state is LOCAL to the cell. Earlier this lived in the parent
// (editingCell/editValue), but PrimeReact memoizes body cells by row data, so a
// parent state change never re-rendered the cell into its editor. Keeping the
// editor state here makes editing independent of the table's row memoization and
// avoids per-keystroke parent re-renders. The cell only calls `onCommitEdit`
// (with the new value) once, on commit.

export interface CellContentProps<R extends Row> {
  row: R;
  col: BrowserColumn<R>;
  rowId: string;
  onCommitEdit: (rowId: string, field: string, value: string) => Promise<void> | void;
  hasOnUpdate: boolean;
}

export function CellContent<R extends Row>({
  row,
  col,
  rowId,
  onCommitEdit,
  hasOnUpdate,
}: CellContentProps<R>) {
  const tCell = useTranslations('dataBrowser');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  // Guards the redundant blur that fires when the editor unmounts after the
  // user already resolved the edit with Enter (commit) or Escape (cancel).
  const resolvedRef = useRef(false);

  const rawValue = row[col.key];

  const startEditing = () => {
    setDraft(rawValue === null || rawValue === undefined ? '' : String(rawValue));
    resolvedRef.current = false;
    setEditing(true);
  };
  const commit = () => {
    resolvedRef.current = true;
    setEditing(false);
    void onCommitEdit(rowId, col.key, draft);
  };
  const cancel = () => {
    resolvedRef.current = true;
    setEditing(false);
  };

  if (editing) {
    if (col.editType === 'select' && col.editOptions) {
      return (
        <select
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={() => { resolvedRef.current = false; }}
          onBlur={() => { if (!resolvedRef.current) commit(); }}
          // biome-ignore lint/a11y/noAutofocus: needed for inline editing UX
          autoFocus
          className={cl.editSelect}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.stopPropagation(); cancel(); }
            else if (e.key === 'Enter') { e.stopPropagation(); commit(); }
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
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={() => { resolvedRef.current = false; }}
        onBlur={() => { if (!resolvedRef.current) commit(); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          else if (e.key === 'Escape') cancel();
          e.stopPropagation();
        }}
        // biome-ignore lint/a11y/noAutofocus: needed for inline editing UX
        autoFocus
        className={cl.editInput}
        onClick={(e) => e.stopPropagation()}
      />
    );
  }

  const content = col.render ? col.render(rawValue, row) : String(rawValue ?? '—');
  // Plain-string cells get a native tooltip so ellipsis-truncated text stays readable.
  const overflowTitle = col.render ? undefined : String(rawValue ?? '');

  if (col.editable && hasOnUpdate) {
    return (
      <button
        type="button"
        tabIndex={0}
        className={cl.editableCell}
        title={tCell('clickToEdit')}
        onClick={(e) => {
          e.stopPropagation();
          startEditing();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'F2') {
            e.preventDefault();
            e.stopPropagation();
            startEditing();
          }
        }}
      >
        {content}
      </button>
    );
  }

  if (overflowTitle) {
    return (
      <span className="block overflow-hidden text-ellipsis whitespace-nowrap" title={overflowTitle}>
        {content}
      </span>
    );
  }

  return <>{content}</>;
}
