'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { BrowserColumn, FilterGroup, Row } from '../types';
import { cl } from '../styles';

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

  return (
    <div className={cl.filterChipsRow} role="status" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', paddingBottom: 8 }}>
      {filterGroups.map((group) =>
        group.conditions.length > 0 ? (
          <span key={group.id} style={{
            display: 'inline-flex', alignItems: 'center', gap: 4,
            padding: '2px 8px 2px 6px', borderRadius: 99, fontSize: 12,
            background: group.operator === 'OR' ? '#f5f3ff' : '#eff6ff',
            border: `1px solid ${group.operator === 'OR' ? '#c4b5fd' : '#bfdbfe'}`,
            color: group.operator === 'OR' ? '#5b21b6' : '#1e40af'
          }}>
            <span style={{ fontWeight: 600, fontSize: 10, textTransform: 'uppercase' as const, opacity: 0.7 }}>{group.operator}</span>
            {group.conditions.reduce<ReactNode[]>((acc, c, i) => {
              const colLabel = columns.find((col) => col.key === c.field)?.header ?? c.field;
              const el = <span key={c.id}>{colLabel} {c.op} {c.value || '…'}</span>;
              return i === 0 ? [el] : [...acc, <span key={`sep-${i}`} style={{ opacity: 0.5 }}>{group.operator === 'OR' ? '|' : '·'}</span>, el];
            }, [])}
            <button type="button" onClick={() => onRemoveGroup(group.id)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', fontSize: 13, lineHeight: 1, padding: '0 0 0 2px', opacity: 0.7 }}>×</button>
          </span>
        ) : null
      )}
      <button type="button" onClick={onEdit}
        style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--color-primary)', textDecoration: 'underline', padding: '0 4px' }}>
        {t('edit')}
      </button>
      <button type="button" onClick={onClearAll}
        style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--color-muted)', textDecoration: 'underline', padding: '0 4px' }}>
        {t('clearAll')}
      </button>
    </div>
  );
}
