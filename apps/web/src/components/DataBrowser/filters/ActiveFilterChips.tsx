'use client';

import { useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';
import type { BrowserColumn, FilterGroup, Row } from '../types';

// ─── Active filter chips row (below the toolbar) ───────────────────────────────

interface ActiveFilterChipsProps<R extends Row> {
  filterGroups: FilterGroup[];
  columns: BrowserColumn<R>[];
  onRemoveGroup: (id: string) => void;
  onEdit: () => void;
  onClearAll: () => void;
}

export function ActiveFilterChips<R extends Row>({
  filterGroups,
  columns,
  onRemoveGroup,
  onEdit,
  onClearAll,
}: ActiveFilterChipsProps<R>) {
  const t = useTranslations('dataBrowser');
  const totalConds = filterGroups.reduce((n, g) => n + g.conditions.length, 0);

  return (
    // Plain container — NOT a live region. The earlier `role="status"` would
    // re-announce the whole control set (chips + Edit + Clear all) on every
    // filter change and mislabel the buttons as a status message. The visible
    // "N filters" lead gives sighted context; each chip/button is self-labeled.
    <div style={s.row}>
      <span style={s.lead}>
        <span className="pi pi-filter-fill" style={s.leadIcon} aria-hidden="true" />
        {t('filter.chipsLabel', { count: totalConds })}
      </span>

      {filterGroups.map((group, i) => {
        const first = group.conditions[0];
        if (!first) return null;
        const isAnd = group.operator === 'AND';
        const label =
          group.conditions.length === 1
            ? `${columns.find((c) => c.key === first.field)?.header ?? first.field} ${first.op} "${first.value}"`
            : t('filter.chipGroupLabel', { number: i + 1, count: group.conditions.length });
        return (
          <span
            key={group.id}
            style={{
              ...s.chip,
              background: isAnd ? '#eff6ff' : '#f5f3ff',
              color: isAnd ? '#1e40af' : '#5b21b6',
              border: `1px solid ${isAnd ? '#bfdbfe' : '#ddd6fe'}`,
            }}
          >
            {label}
            <button
              type="button"
              onClick={() => onRemoveGroup(group.id)}
              style={s.chipRemove}
              aria-label={t('filter.removeGroupAriaLabel')}
            >
              ×
            </button>
          </span>
        );
      })}

      <button type="button" onClick={onEdit} style={s.editBtn}>
        {t('edit')}
      </button>
      <button type="button" onClick={onClearAll} style={s.clearBtn}>
        {t('clearAll')}
      </button>
    </div>
  );
}

const s: Record<string, CSSProperties> = {
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    padding: '4px 0 6px',
  },
  lead: {
    fontSize: 12,
    color: 'var(--color-muted)',
    fontWeight: 500,
    flexShrink: 0,
  },
  leadIcon: { marginRight: 5, fontSize: 11 },
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    padding: '2px 6px 2px 10px',
    borderRadius: 99,
    fontSize: 12,
  },
  chipRemove: {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    color: 'inherit',
    fontSize: 14,
    lineHeight: 1,
    padding: '0 0 0 2px',
    opacity: 0.7,
  },
  editBtn: {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    fontSize: 12,
    color: 'var(--color-primary)',
    textDecoration: 'underline',
    padding: '2px 4px',
  },
  clearBtn: {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    fontSize: 12,
    color: 'var(--color-muted)',
    textDecoration: 'underline',
    padding: '2px 4px',
  },
};
