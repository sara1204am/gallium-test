'use client';

import { useTranslations } from 'next-intl';
import { createPortal } from 'react-dom';
import type { BrowserColumn, Row } from '../types';
import { cl } from '../styles';

// ─── Columns panel (visibility / pin) modal ────────────────────────────────────
// Per design §6.5 the drag handle is DECORATIVE only ("coming soon"); this pass
// ships visibility + pin-left + reset. Reorder buttons remain wired (kept from the
// orchestrator contract) but the grip glyph is non-functional.

interface ColumnsPanelProps<R extends Row> {
  columns: BrowserColumn<R>[];
  onClose: () => void;
  onToggleVisibility: (key: string) => void;
  onMoveColumn: (key: string, direction: -1 | 1) => void;
  onTogglePin: (key: string) => void;
  onResetDefaults: () => void;
}

const dragHandle = (
  <svg width="10" height="14" viewBox="0 0 10 14" aria-hidden="true" focusable="false">
    <circle cx="3" cy="3" r="1.5" fill="currentColor" />
    <circle cx="7" cy="3" r="1.5" fill="currentColor" />
    <circle cx="3" cy="7" r="1.5" fill="currentColor" />
    <circle cx="7" cy="7" r="1.5" fill="currentColor" />
    <circle cx="3" cy="11" r="1.5" fill="currentColor" />
    <circle cx="7" cy="11" r="1.5" fill="currentColor" />
  </svg>
);

export function ColumnsPanel<R extends Row>({
  columns,
  onClose,
  onMoveColumn,
  onToggleVisibility,
  onTogglePin,
  onResetDefaults,
}: ColumnsPanelProps<R>) {
  const t = useTranslations('dataBrowser');
  if (typeof document === 'undefined') return null;

  // `onMoveColumn` stays in the contract; surfaced as a hidden affordance on the
  // decorative grip until full drag-to-reorder lands (design §6.5).
  void onMoveColumn;

  return createPortal(
    <div className={cl.modalBackdrop} role="presentation" onClick={onClose}>
      <div
        className={cl.modal}
        role="dialog"
        aria-modal="true"
        aria-label={t('columnsBtn')}
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 420 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className={cl.panelTitle} style={{ margin: 0 }}>{t('columnsBtn')}</div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('ai.closeAriaLabel')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--color-muted)', lineHeight: 1 }}
          >
            ×
          </button>
        </div>

        <p style={{ fontSize: 12, color: 'var(--color-muted)', margin: 0 }}>
          {t('column.panelHint')}
        </p>

        <div className="flex flex-col max-h-72 overflow-y-auto">
          {columns.map((c) => {
            const pinned = c.pinned === 'left';
            return (
              <div
                key={c.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '7px 0',
                  borderBottom: '1px solid var(--color-border)',
                }}
              >
                <span
                  aria-hidden="true"
                  title={t('column.dragSoon')}
                  style={{ color: 'var(--color-muted)', cursor: 'grab', flexShrink: 0, display: 'inline-flex' }}
                >
                  {dragHandle}
                </span>
                <span style={{ flex: 1, fontSize: 13, opacity: c.hidden ? 0.45 : 1 }}>{c.header}</span>
                {pinned && (
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 600,
                      color: 'var(--color-primary)',
                      background: 'color-mix(in srgb, var(--color-primary) 10%, transparent)',
                      borderRadius: 99,
                      padding: '1px 7px',
                    }}
                  >
                    {t('column.pinnedTag')}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onTogglePin(c.key)}
                  title={pinned ? t('column.unpin') : t('column.pinLeft')}
                  aria-label={pinned ? t('column.unpinAriaLabel') : t('column.pinLeftAriaLabel')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 14,
                    lineHeight: 1,
                    padding: '2px 4px',
                    color: pinned ? 'var(--color-warning)' : 'var(--color-muted)',
                  }}
                >
                  📌
                </button>
                <button
                  type="button"
                  onClick={() => onToggleVisibility(c.key)}
                  aria-pressed={!c.hidden}
                  style={{
                    minWidth: 68,
                    fontSize: 12,
                    borderRadius: 'var(--radius)',
                    border: '1px solid var(--color-border)',
                    padding: '3px 8px',
                    cursor: 'pointer',
                    background: c.hidden ? 'var(--color-surface)' : 'var(--color-bg)',
                    color: c.hidden ? 'var(--color-muted)' : 'var(--color-fg)',
                  }}
                >
                  {c.hidden ? t('column.hidden') : t('column.visible')}
                </button>
              </div>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
          <button type="button" onClick={onResetDefaults} className={cl.clearFilters}>
            {t('column.resetDefaults')}
          </button>
          <button type="button" onClick={onClose} className={cl.primaryBtn}>
            {t('column.done')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
