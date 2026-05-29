'use client';

import type { CSSProperties, ReactNode } from 'react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { BrowserColumn, Row, RowAction } from '../types';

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

/** Status-derived palette (matches the prototype STATUS_DOT map; neutral fallback). */
const STATUS_DOT: Record<string, string> = {
  active: '#16a34a',
  inactive: '#9ca3af',
  pending: '#d97706',
  suspended: '#dc2626',
};
const NEUTRAL_DOT = '#9ca3af';

function dotColor(statusVal: string | undefined): string {
  if (!statusVal) return NEUTRAL_DOT;
  return STATUS_DOT[statusVal.toLowerCase()] ?? NEUTRAL_DOT;
}

/** Translucent fill from a hex dot color, for the avatar background. */
function dotTint(hex: string): string {
  const clean = hex.replace(/^#/, '');
  if (clean.length < 6) return 'var(--color-surface)';
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},0.15)`;
}

/** Up-to-two-letter initials from a display string. */
function initials(label: string): string {
  const parts = label.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return '?';
  if (parts.length === 1) return first.slice(0, 2).toUpperCase();
  const last = parts[parts.length - 1] ?? first;
  return ((first[0] ?? '') + (last[0] ?? '')).toUpperCase();
}

export function CardView<R extends Row>({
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
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  if (rows.length === 0) {
    return <div style={s.emptyWrap}>{emptyNode ?? <p style={s.emptyText}>{t('noResults')}</p>}</div>;
  }

  // Generic field mapping (no hardcoded domain names):
  //  - statusCol: a column keyed `status` if present → drives avatar color + tag
  //  - titleCol: first non-status column → avatar initials + primary name line
  //  - subtitleCol: second non-status column → secondary (email-style) line
  //  - fieldCols: remaining columns → label/value rows
  const statusCol = columns.find((c) => c.key === 'status');
  const nonStatus = columns.filter((c) => c.key !== 'status');
  const titleCol = nonStatus[0];
  const subtitleCol = nonStatus[1];
  const fieldCols = nonStatus.slice(2);

  return (
    <div style={s.grid}>
      {rows.map((row) => {
        const id = String(row[rowKey]);
        const isSelected = selected.has(id);

        const statusRaw = statusCol ? row[statusCol.key] : undefined;
        const statusVal = statusRaw == null ? undefined : String(statusRaw);
        const dot = dotColor(statusVal);

        const titleText = titleCol ? String(row[titleCol.key] ?? '') : id;
        const titleNode: ReactNode = titleCol?.render
          ? titleCol.render(row[titleCol.key], row)
          : titleText || id;
        const subtitleNode: ReactNode | null = subtitleCol
          ? subtitleCol.render
            ? subtitleCol.render(row[subtitleCol.key], row)
            : String(row[subtitleCol.key] ?? '')
          : null;

        const actions = rowActions?.filter((a) => !a.hidden?.(row)) ?? [];

        return (
          <div
            key={id}
            style={{
              ...s.card,
              borderColor: isSelected ? 'var(--color-primary)' : 'var(--color-border)',
              boxShadow: isSelected ? '0 0 0 3px rgba(37,99,235,0.1)' : '0 1px 3px rgba(0,0,0,0.05)',
              cursor: onRowClick ? 'pointer' : 'default',
            }}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            onKeyDown={
              onRowClick
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onRowClick(row);
                    }
                  }
                : undefined
            }
            onMouseEnter={(e) => {
              if (!isSelected) {
                e.currentTarget.style.borderColor = 'var(--color-primary)';
                e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.08)';
              }
            }}
            onMouseLeave={(e) => {
              if (!isSelected) {
                e.currentTarget.style.borderColor = 'var(--color-border)';
                e.currentTarget.style.boxShadow = '0 1px 3px rgba(0,0,0,0.05)';
              }
            }}
            role={onRowClick ? 'button' : undefined}
            tabIndex={onRowClick ? 0 : undefined}
          >
            {/* Header: avatar + name/subtitle + select checkbox */}
            <div style={s.header}>
              <div style={{ ...s.avatar, background: dotTint(dot), color: dot }}>
                {initials(titleText || id)}
              </div>
              <div style={s.headerText}>
                <div style={s.name} title={titleText || undefined}>
                  {titleNode}
                </div>
                {subtitleNode != null && subtitleNode !== '' && (
                  <div style={s.subtitle}>{subtitleNode}</div>
                )}
              </div>
              <div
                style={s.check}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(id);
                }}
              >
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => onSelect(id)}
                  onClick={(e) => e.stopPropagation()}
                  aria-label={t('bulk.selectRowAriaLabel')}
                />
              </div>
            </div>

            {/* Fields: status tag + label/value rows */}
            <div style={s.fields}>
              {statusCol && (
                <div style={s.fieldRow}>
                  <span style={s.fieldLabel}>{statusCol.header}</span>
                  {statusCol.render ? (
                    statusCol.render(statusRaw, row)
                  ) : (
                    <span style={{ ...s.statusTag, background: dotTint(dot), color: dot }}>
                      <span style={{ ...s.statusDot, background: dot }} />
                      {statusVal ?? '—'}
                    </span>
                  )}
                </div>
              )}
              {fieldCols.map((col) => (
                <div key={col.key} style={s.fieldRow}>
                  <span style={s.fieldLabel}>{col.header}</span>
                  <span style={s.fieldValue}>
                    {col.render ? col.render(row[col.key], row) : String(row[col.key] ?? '—')}
                  </span>
                </div>
              ))}
            </div>

            {/* Footer: actions menu */}
            {actions.length > 0 && (
              <div style={s.footer} onClick={(e) => e.stopPropagation()}>
                <div style={s.menuWrap}>
                  <button
                    type="button"
                    style={s.actionsBtn}
                    aria-label={t('rowActionsAriaLabel')}
                    aria-haspopup="menu"
                    aria-expanded={openMenu === id}
                    onClick={() => setOpenMenu(openMenu === id ? null : id)}
                  >
                    <span aria-hidden>⋯</span>
                  </button>
                  {openMenu === id && (
                    <>
                      <div style={s.menuBackdrop} onClick={() => setOpenMenu(null)} />
                      <div style={s.menu} role="menu">
                        {actions.map((a) => (
                          <button
                            key={a.label}
                            type="button"
                            role="menuitem"
                            disabled={a.disabled?.(row)}
                            onClick={() => {
                              void a.onClick(row);
                              setOpenMenu(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setOpenMenu(null);
                            }}
                            style={{
                              ...s.menuItem,
                              color: a.danger ? 'var(--color-danger)' : 'var(--color-fg)',
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = 'var(--color-surface)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'none';
                            }}
                          >
                            {a.label}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

const s: Record<string, CSSProperties> = {
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
    gap: 14,
    padding: '14px 0',
  },
  card: {
    background: 'var(--color-bg)',
    border: '1.5px solid var(--color-border)',
    borderRadius: 8,
    padding: 14,
    position: 'relative',
    transition: 'border-color 0.15s, box-shadow 0.15s',
  },
  header: { display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 10 },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 13,
    fontWeight: 700,
    flexShrink: 0,
  },
  headerText: { flex: 1, minWidth: 0 },
  name: {
    fontWeight: 600,
    fontSize: 13,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  subtitle: {
    fontSize: 12,
    color: 'var(--color-muted)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  check: { flexShrink: 0, display: 'flex', alignItems: 'center' },
  fields: { display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 10 },
  fieldRow: { display: 'flex', alignItems: 'center', gap: 6 },
  fieldLabel: { fontSize: 11, color: 'var(--color-muted)', width: 56, flexShrink: 0 },
  fieldValue: {
    fontSize: 12,
    color: 'var(--color-fg)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  statusTag: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    padding: '1px 9px',
    fontSize: 11,
    fontWeight: 600,
    textTransform: 'capitalize',
  },
  statusDot: { width: 6, height: 6, borderRadius: '50%', flexShrink: 0 },
  footer: {
    borderTop: '1px solid var(--color-border)',
    paddingTop: 8,
    display: 'flex',
    justifyContent: 'flex-end',
  },
  menuWrap: { position: 'relative' },
  actionsBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '4px 10px',
    fontSize: 12,
    cursor: 'pointer',
    color: 'var(--color-fg)',
  },
  menuBackdrop: { position: 'fixed', inset: 0, zIndex: 50 },
  menu: {
    position: 'absolute',
    right: 0,
    bottom: '100%',
    marginBottom: 4,
    zIndex: 51,
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 8,
    boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
    minWidth: 160,
    overflow: 'hidden',
    paddingTop: 4,
    paddingBottom: 4,
  },
  menuItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    width: '100%',
    padding: '7px 14px',
    background: 'none',
    border: 'none',
    textAlign: 'left',
    cursor: 'pointer',
    fontSize: 13,
  },
  emptyWrap: { display: 'flex', justifyContent: 'center', padding: '48px 0' },
  emptyText: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
};
