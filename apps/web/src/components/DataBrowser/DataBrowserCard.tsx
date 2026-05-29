'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { BrowserColumn, Row, RowAction } from './types';

interface Props<R extends Row> {
  rows: R[];
  columns: BrowserColumn<R>[];
  rowKey: keyof R;
  selected: Set<string>;
  onSelect: (id: string) => void;
  onRowClick?: (row: R) => void;
  rowActions?: RowAction<R>[];
  emptyNode?: ReactNode;
}

export function DataBrowserCard<R extends Row>({
  rows,
  columns,
  rowKey,
  selected,
  onSelect,
  onRowClick,
  rowActions,
  emptyNode,
}: Props<R>) {
  const t = useTranslations('dataBrowser');
  if (rows.length === 0) {
    return <div style={s.emptyWrap}>{emptyNode ?? <p style={s.emptyText}>{t('noResults')}</p>}</div>;
  }

  return (
    <div style={s.grid}>
      {rows.map((row) => {
        const id = String(row[rowKey]);
        const isSelected = selected.has(id);
        return (
          <div
            key={id}
            style={{
              ...s.card,
              ...(isSelected ? s.cardSelected : {}),
              cursor: onRowClick ? 'pointer' : 'default',
            }}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            onKeyDown={onRowClick ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onRowClick(row);
              }
            } : undefined}
            role={onRowClick ? 'button' : undefined}
            tabIndex={onRowClick ? 0 : undefined}
          >
            <div
              style={s.cardCheck}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(id);
              }}
            >
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => onSelect(id)}
                aria-label={t('bulk.selectRowAriaLabel')}
              />
            </div>

            {columns.map((col) => (
              <div key={col.key} style={s.field}>
                <span style={s.fieldLabel}>{col.header}</span>
                <span style={s.fieldValue}>
                  {col.render ? col.render(row[col.key], row) : String(row[col.key] ?? '—')}
                </span>
              </div>
            ))}

            {rowActions && rowActions.length > 0 && (
              <div style={s.actions} onClick={(e) => e.stopPropagation()}>
                {rowActions.map((a) => (
                  <button
                    key={a.label}
                    type="button"
                    disabled={a.disabled?.(row)}
                    onClick={() => void a.onClick(row)}
                    style={a.danger ? s.actionBtnDanger : s.actionBtn}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
    gap: 16,
    padding: '4px 0',
  },
  card: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 16,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    background: 'var(--color-bg)',
    position: 'relative',
    transition: 'box-shadow 0.15s',
  },
  cardSelected: {
    boxShadow: '0 0 0 2px var(--color-primary)',
    background: 'color-mix(in srgb, var(--color-primary) 4%, var(--color-bg))',
  },
  cardCheck: { position: 'absolute', top: 12, right: 12 },
  field: { display: 'flex', flexDirection: 'column', gap: 2 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: 600,
    color: 'var(--color-muted)',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  fieldValue: { fontSize: 14, color: 'var(--color-fg)' },
  actions: {
    display: 'flex',
    gap: 6,
    paddingTop: 8,
    borderTop: '1px solid var(--color-border)',
    marginTop: 4,
    flexWrap: 'wrap',
  },
  actionBtn: {
    background: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '3px 10px',
    fontSize: 12,
    cursor: 'pointer',
  },
  actionBtnDanger: {
    background: 'var(--color-danger)',
    color: '#fff',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '3px 10px',
    fontSize: 12,
    cursor: 'pointer',
  },
  emptyWrap: { display: 'flex', justifyContent: 'center', padding: '48px 0' },
  emptyText: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
};
