'use client';

import { useTranslations } from 'next-intl';
import { createPortal } from 'react-dom';
import type { BrowserColumn, Row } from '../types';
import { cl } from '../styles';

// ─── Columns panel (visibility / order / pin) modal ────────────────────────────

interface ColumnsPanelProps<R extends Row> {
  columns: BrowserColumn<R>[];
  onClose: () => void;
  onToggleVisibility: (key: string) => void;
  onMoveColumn: (key: string, direction: -1 | 1) => void;
  onTogglePin: (key: string) => void;
  onResetDefaults: () => void;
}

export function ColumnsPanel<R extends Row>({
  columns,
  onClose,
  onToggleVisibility,
  onMoveColumn,
  onTogglePin,
  onResetDefaults,
}: ColumnsPanelProps<R>) {
  const t = useTranslations('dataBrowser');
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className={cl.modalBackdrop} role="presentation" onClick={onClose}>
      <div className={cl.modal} role="dialog" aria-modal="true" aria-label={t('columnsBtn')} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div className={cl.panelTitle} style={{ margin: 0 }}>{t('columnsBtn')}</div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--color-muted)', lineHeight: 1 }}>×</button>
        </div>
        <div className={[cl.columnList, 'max-h-72 overflow-y-auto'].join(' ')}>
          {columns.map((c) => (
            <label key={c.key} className={cl.columnItem}>
              <input type="checkbox" checked={!c.hidden} onChange={() => onToggleVisibility(c.key)} />
              <span className={cl.columnItemLabel}>{c.header}</span>
              <span className={cl.columnOrderBtns}>
                <button type="button" onClick={(e) => { e.preventDefault(); onMoveColumn(c.key, -1); }} className={cl.pinBtn} aria-label={t('column.moveLeftAriaLabel')}>←</button>
                <button type="button" onClick={(e) => { e.preventDefault(); onMoveColumn(c.key, 1); }} className={cl.pinBtn} aria-label={t('column.moveRightAriaLabel')}>→</button>
              </span>
              <button type="button" onClick={() => onTogglePin(c.key)} className={cl.pinBtn} title={c.pinned === 'left' ? t('column.unpin') : t('column.pinLeft')} aria-label={c.pinned === 'left' ? t('column.unpinAriaLabel') : t('column.pinLeftAriaLabel')}>
                {c.pinned === 'left' ? '📌' : '📍'}
              </button>
            </label>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
          <button type="button" onClick={onResetDefaults} className={cl.clearFilters}>{t('column.resetDefaults')}</button>
          <button type="button" onClick={onClose} className={cl.bulkBtn}>{t('column.done')}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
