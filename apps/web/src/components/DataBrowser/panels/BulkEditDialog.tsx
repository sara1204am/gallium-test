'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { createPortal } from 'react-dom';
import type { BrowserColumn, Row } from '../types';
import { cl } from '../styles';

// ─── Bulk edit dialog ──────────────────────────────────────────────────────────
// Field select → value input/select → "Will set X = Y" preview → Apply with
// progress (busy → Done! → close). `onApply` runs the existing per-row update
// path in the orchestrator (`onUpdate` per selected row); the wiring is unchanged.

interface BulkEditDialogProps<R extends Row> {
  editableColumns: BrowserColumn<R>[];
  bulkEditField: string;
  setBulkEditField: (v: string) => void;
  bulkEditValue: string;
  setBulkEditValue: (v: string) => void;
  /** Number of selected rows the edit will apply to. */
  selectedCount: number;
  onClose: () => void;
  /** Runs the per-row update. May be async so the dialog can show progress. */
  onApply: () => void | Promise<void>;
}

export function BulkEditDialog<R extends Row>({
  editableColumns,
  bulkEditField,
  setBulkEditField,
  bulkEditValue,
  setBulkEditValue,
  selectedCount,
  onClose,
  onApply,
}: BulkEditDialogProps<R>) {
  const t = useTranslations('dataBrowser');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (typeof document === 'undefined') return null;

  const selectedCol = editableColumns.find((c) => c.key === bulkEditField);
  const fieldLabel = selectedCol?.header ?? bulkEditField;
  const canApply = !!bulkEditField && bulkEditValue.length > 0 && !busy && !done;

  async function apply() {
    if (!bulkEditField || bulkEditValue.length === 0) return;
    setBusy(true);
    try {
      await onApply();
      setBusy(false);
      setDone(true);
      // brief success confirmation before the orchestrator unmounts the dialog
      setTimeout(() => onClose(), 900);
    } catch {
      setBusy(false);
    }
  }

  const labelStyle: React.CSSProperties = {
    fontSize: 11,
    fontWeight: 600,
    color: 'var(--color-muted)',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  };

  return createPortal(
    <div className={cl.modalBackdrop} role="presentation" onClick={busy ? undefined : onClose}>
      <div
        className={cl.modal}
        role="dialog"
        aria-modal="true"
        aria-busy={busy}
        aria-label={t('bulk.editDialogTitle')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={cl.panelTitle}>{t('bulk.editDialogTitle')}</div>

        <label className={cl.filterField}>
          <span style={labelStyle}>{t('bulk.field')}</span>
          <select
            value={bulkEditField}
            disabled={busy || done}
            onChange={(e) => {
              setBulkEditField(e.target.value);
              setBulkEditValue('');
            }}
            className={cl.filterInput}
          >
            {editableColumns.map((col) => (
              <option key={col.key} value={col.key}>{col.header}</option>
            ))}
          </select>
        </label>

        {bulkEditField && (
          <label className={cl.filterField}>
            <span style={labelStyle}>{t('bulk.value')}</span>
            {selectedCol?.editType === 'select' ? (
              <select
                value={bulkEditValue}
                disabled={busy || done}
                onChange={(e) => setBulkEditValue(e.target.value)}
                className={cl.filterInput}
              >
                <option value="">{t('bulk.choosePlaceholder')}</option>
                {(selectedCol.editOptions ?? []).map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            ) : (
              <input
                value={bulkEditValue}
                disabled={busy || done}
                onChange={(e) => setBulkEditValue(e.target.value)}
                placeholder={t('bulk.valuePlaceholder')}
                className={cl.filterInput}
              />
            )}
          </label>
        )}

        {bulkEditField && bulkEditValue.length > 0 && (
          <div
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius)',
              padding: '8px 12px',
              fontSize: 12,
              color: 'var(--color-muted)',
            }}
          >
            {t.rich('bulk.preview', {
              count: selectedCount,
              field: () => <strong style={{ color: 'var(--color-fg)' }}>{fieldLabel}</strong>,
              value: () => <strong style={{ color: 'var(--color-primary)' }}>&quot;{bulkEditValue}&quot;</strong>,
            })}
          </div>
        )}

        <div className={cl.modalActions}>
          <button type="button" onClick={onClose} disabled={busy} className={cl.toolbarBtn}>
            {t('bulk.cancel')}
          </button>
          <button
            type="button"
            onClick={() => void apply()}
            disabled={!canApply}
            className={cl.primaryBtn}
            style={done ? { background: '#059669' } : undefined}
          >
            {done
              ? t('bulk.done')
              : busy
                ? t('bulk.applying')
                : t('bulk.applyCount', { count: selectedCount })}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
