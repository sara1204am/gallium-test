'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Modal } from '@/components/databrowser-ui';
import type { BrowserColumn, Row } from '../types';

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

  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      title={t('bulk.editDialogTitle')}
      icon="edit"
      size="sm"
      footer={
        <>
          <span className="spacer" />
          <button type="button" onClick={onClose} disabled={busy} className="g-btn g-btn-sm g-btn-secondary">
            {t('bulk.cancel')}
          </button>
          <button
            type="button"
            onClick={() => void apply()}
            disabled={!canApply}
            className={`g-btn g-btn-sm ${done ? 'g-btn-text' : 'g-btn-primary'}`}
            style={done ? { background: 'var(--g-success)', color: '#fff' } : undefined}
          >
            {done ? t('bulk.done') : busy ? t('bulk.applying') : t('bulk.applyCount', { count: selectedCount })}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} aria-busy={busy}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span className="g-field-label">{t('bulk.field')}</span>
          <select
            value={bulkEditField}
            disabled={busy || done}
            onChange={(e) => {
              setBulkEditField(e.target.value);
              setBulkEditValue('');
            }}
            className="g-select"
          >
            {editableColumns.map((col) => (
              <option key={col.key} value={col.key}>
                {col.header}
              </option>
            ))}
          </select>
        </label>

        {bulkEditField && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span className="g-field-label">{t('bulk.value')}</span>
            {selectedCol?.editType === 'select' ? (
              <select
                value={bulkEditValue}
                disabled={busy || done}
                onChange={(e) => setBulkEditValue(e.target.value)}
                className="g-select"
              >
                <option value="">{t('bulk.choosePlaceholder')}</option>
                {(selectedCol.editOptions ?? []).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={bulkEditValue}
                disabled={busy || done}
                onChange={(e) => setBulkEditValue(e.target.value)}
                placeholder={t('bulk.valuePlaceholder')}
                className="g-input"
              />
            )}
          </label>
        )}

        {bulkEditField && bulkEditValue.length > 0 && (
          <div
            style={{
              background: 'var(--g-surface-2)',
              border: '1px solid var(--g-border)',
              borderRadius: 'var(--g-radius)',
              padding: '8px 12px',
              fontSize: 12,
              color: 'var(--g-muted)',
            }}
          >
            {t.rich('bulk.preview', {
              count: selectedCount,
              field: () => <strong style={{ color: 'var(--g-text)' }}>{fieldLabel}</strong>,
              value: () => <strong style={{ color: 'var(--g-primary)' }}>&quot;{bulkEditValue}&quot;</strong>,
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
