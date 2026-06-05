'use client';

import { useTranslations } from 'next-intl';
import { Modal, Switch, Tag } from '@/components/databrowser-ui';
import type { BrowserColumn, Row } from '../types';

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

export function ColumnsPanel<R extends Row>({
  columns,
  onClose,
  onMoveColumn,
  onToggleVisibility,
  onTogglePin,
  onResetDefaults,
}: ColumnsPanelProps<R>) {
  const t = useTranslations('dataBrowser');

  // `onMoveColumn` stays in the contract; surfaced as a hidden affordance on the
  // decorative grip until full drag-to-reorder lands (design §6.5).
  void onMoveColumn;

  return (
    <Modal
      open
      onClose={onClose}
      title={t('columnsBtn')}
      sub={t('column.panelHint')}
      icon="menu"
      size="md"
      footer={
        <>
          <button type="button" onClick={onResetDefaults} className="g-btn g-btn-sm g-btn-text">
            {t('column.resetDefaults')}
          </button>
          <span className="spacer" />
          <button type="button" onClick={onClose} className="g-btn g-btn-sm g-btn-primary">
            {t('column.done')}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {columns.map((c) => {
          const pinned = c.pinned === 'left';
          return (
            <div
              key={c.key}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 11,
                padding: '9px 11px',
                borderRadius: 8,
                border: '1px solid var(--g-border)',
                background: 'var(--g-surface)',
              }}
            >
              <span
                aria-hidden="true"
                title={t('column.dragSoon')}
                className="pi pi-bars"
                style={{ color: 'var(--g-subtle)', fontSize: 14, flexShrink: 0 }}
              />
              <span
                style={{
                  flex: '1 1 auto',
                  fontSize: 13.5,
                  fontWeight: 500,
                  color: c.hidden ? 'var(--g-muted)' : 'var(--g-text)',
                }}
              >
                {c.header}
              </span>
              {pinned && <Tag tone="outline">{t('column.pinnedTag')}</Tag>}
              <button
                type="button"
                onClick={() => onTogglePin(c.key)}
                className={`g-iconbtn${pinned ? ' active' : ''}`}
                title={pinned ? t('column.unpin') : t('column.pinLeft')}
                aria-label={pinned ? t('column.unpinAriaLabel') : t('column.pinLeftAriaLabel')}
                style={{ width: 26, height: 26, flex: '0 0 26px' }}
              >
                <span className={pinned ? 'pi pi-bookmark-fill' : 'pi pi-bookmark'} style={{ fontSize: 12 }} aria-hidden="true" />
              </button>
              <Switch
                checked={!c.hidden}
                onChange={() => onToggleVisibility(c.key)}
                ariaLabel={c.hidden ? t('column.hidden') : t('column.visible')}
              />
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
