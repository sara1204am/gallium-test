'use client';

import { useTranslations } from 'next-intl';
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
    <div className="g-chips">
      <span style={{ fontSize: 12, color: 'var(--g-muted)', fontWeight: 500, flexShrink: 0 }}>
        <span className="pi pi-filter-fill" style={{ marginInlineEnd: 5, fontSize: 11 }} aria-hidden="true" />
        {t('filter.chipsLabel', { count: totalConds })}
      </span>

      {filterGroups.map((group, i) => {
        const first = group.conditions[0];
        if (!first) return null;
        const isOr = group.operator === 'OR';
        const label =
          group.conditions.length === 1
            ? `${columns.find((c) => c.key === first.field)?.header ?? first.field} ${first.op} "${first.value}"`
            : t('filter.chipGroupLabel', { number: i + 1, count: group.conditions.length });
        return (
          <span key={group.id} className={`g-chip${isOr ? ' or' : ''}`}>
            <span>{label}</span>
            <button
              type="button"
              className="x"
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 0 }}
              title={t('filter.removeGroupAriaLabel')}
              aria-label={t('filter.removeGroupAriaLabel')}
              onClick={() => onRemoveGroup(group.id)}
            >
              <span className="pi pi-times" aria-hidden="true" />
            </button>
          </span>
        );
      })}

      <button type="button" onClick={onEdit} className="g-chip-clear">
        <span className="pi pi-pencil" style={{ fontSize: 11, marginInlineEnd: 4 }} aria-hidden="true" />
        {t('edit')}
      </button>
      <button type="button" onClick={onClearAll} className="g-chip-clear">
        {t('clearAll')}
      </button>
    </div>
  );
}
