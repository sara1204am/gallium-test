'use client';

import { useTranslations } from 'next-intl';
import { createPortal } from 'react-dom';
import type { BrowserColumn, Row } from '../types';
import { cl } from '../styles';

// ─── Bulk edit dialog ──────────────────────────────────────────────────────────

interface BulkEditDialogProps<R extends Row> {
  editableColumns: BrowserColumn<R>[];
  bulkEditField: string;
  setBulkEditField: (v: string) => void;
  bulkEditValue: string;
  setBulkEditValue: (v: string) => void;
  onClose: () => void;
  onApply: () => void;
}

export function BulkEditDialog<R extends Row>({
  editableColumns,
  bulkEditField,
  setBulkEditField,
  bulkEditValue,
  setBulkEditValue,
  onClose,
  onApply,
}: BulkEditDialogProps<R>) {
  const t = useTranslations('dataBrowser');
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className={cl.modalBackdrop} role="presentation" onClick={onClose}>
      <div
        className={cl.modal}
        role="dialog"
        aria-modal="true"
        aria-label={t('bulk.editDialogTitle')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={cl.panelTitle}>{t('bulk.editDialogTitle')}</div>
        <label className={cl.filterField}>
          <span className={cl.filterLabel}>{t('bulk.field')}</span>
          <select
            value={bulkEditField}
            onChange={(e) => setBulkEditField(e.target.value)}
            className={cl.filterInput}
          >
            {editableColumns.map((col) => (
              <option key={col.key} value={col.key}>{col.header}</option>
            ))}
          </select>
        </label>
        <label className={cl.filterField}>
          <span className={cl.filterLabel}>{t('bulk.value')}</span>
          <input
            value={bulkEditValue}
            onChange={(e) => setBulkEditValue(e.target.value)}
            className={cl.filterInput}
          />
        </label>
        <div className={cl.modalActions}>
          <button type="button" onClick={onClose} className={cl.toolbarBtn}>
            {t('bulk.cancel')}
          </button>
          <button type="button" onClick={onApply} className={cl.primaryBtn}>
            {t('bulk.apply')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
