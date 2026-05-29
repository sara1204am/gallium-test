'use client';

import { useTranslations } from 'next-intl';
import type { BrowserColumn, FilterCondition, FilterGroup, Row } from '../types';

interface Props<R extends Row> {
  columns: BrowserColumn<R>[];
  groups: FilterGroup[];
  onChange: (groups: FilterGroup[]) => void;
}

const OPS: { value: FilterCondition['op']; label: string }[] = [
  { value: 'contains', label: 'contains' },
  { value: 'not_contains', label: 'not contains' },
  { value: 'eq', label: '=' },
  { value: 'neq', label: '≠' },
  { value: 'gt', label: '>' },
  { value: 'gte', label: '≥' },
  { value: 'lt', label: '<' },
  { value: 'lte', label: '≤' },
];

export function FilterBuilder<R extends Row>({ columns, groups, onChange }: Props<R>) {
  const t = useTranslations('dataBrowser');
  function addGroup() {
    onChange([
      ...groups,
      {
        id: crypto.randomUUID(),
        operator: 'AND',
        conditions: [{ id: crypto.randomUUID(), field: columns[0]?.key ?? '', op: 'contains', value: '' }],
      },
    ]);
  }

  function removeGroup(gid: string) {
    onChange(groups.filter((g) => g.id !== gid));
  }

  function addCondition(gid: string) {
    onChange(
      groups.map((g) =>
        g.id === gid
          ? {
              ...g,
              conditions: [
                ...g.conditions,
                { id: crypto.randomUUID(), field: columns[0]?.key ?? '', op: 'contains' as const, value: '' },
              ],
            }
          : g,
      ),
    );
  }

  function removeCondition(gid: string, cid: string) {
    onChange(
      groups.map((g) =>
        g.id === gid ? { ...g, conditions: g.conditions.filter((c) => c.id !== cid) } : g,
      ),
    );
  }

  function updateCondition(gid: string, cid: string, updates: Partial<FilterCondition>) {
    onChange(
      groups.map((g) =>
        g.id === gid
          ? { ...g, conditions: g.conditions.map((c) => (c.id === cid ? { ...c, ...updates } : c)) }
          : g,
      ),
    );
  }

  function toggleOperator(gid: string) {
    onChange(
      groups.map((g) =>
        g.id === gid ? { ...g, operator: g.operator === 'AND' ? 'OR' : 'AND' } : g,
      ),
    );
  }

  return (
    <div style={s.root}>
      <div style={s.header}>
        <span style={s.title}>{t('filter.builderTitle')}</span>
        <button type="button" onClick={addGroup} style={s.addGroupBtn}>
          {t('filter.addGroup')}
        </button>
      </div>
      {groups.length === 0 && (
        <p style={s.hint}>{t('filter.noGroupsHint')}</p>
      )}
      {groups.map((group, gi) => (
        <div key={group.id} style={s.group}>
          <div style={s.groupHeader}>
            <button
              type="button"
              onClick={() => toggleOperator(group.id)}
              style={s.opBtn}
              title={t('filter.toggleOperatorTitle')}
            >
              {group.operator}
            </button>
            <span style={s.groupLabel}>{t('filter.groupLabel', { number: gi + 1 })}</span>
            <button
              type="button"
              onClick={() => removeGroup(group.id)}
              style={s.removeBtn}
              aria-label={t('filter.removeGroupAriaLabel')}
            >
              ×
            </button>
          </div>

          {group.conditions.map((cond) => {
            const selectedColumn = columns.find((c) => c.key === cond.field);
            const inputType =
              selectedColumn?.filterType === 'number' || selectedColumn?.editType === 'number'
                ? 'number'
                : selectedColumn?.filterType === 'date-range'
                  ? 'date'
                  : 'text';
            return (
              <div key={cond.id} style={s.condRow}>
                <select
                  value={cond.field}
                  onChange={(e) => updateCondition(group.id, cond.id, { field: e.target.value })}
                  style={s.select}
                  aria-label={t('filter.fieldAriaLabel')}
                >
                  {columns.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.header}
                    </option>
                  ))}
                </select>
                <select
                  value={cond.op}
                  onChange={(e) =>
                    updateCondition(group.id, cond.id, { op: e.target.value as FilterCondition['op'] })
                  }
                  style={s.selectNarrow}
                  aria-label={t('filter.operatorAriaLabel')}
                >
                  {OPS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                {selectedColumn?.filterType === 'select' ? (
                  <select
                    value={cond.value}
                    onChange={(e) => updateCondition(group.id, cond.id, { value: e.target.value })}
                    style={s.input}
                    aria-label={t('filter.valueAriaLabel')}
                  >
                    <option value="">{t('filterSelectAll')}</option>
                    {(selectedColumn.filterOptions ?? selectedColumn.editOptions ?? []).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={inputType}
                    value={cond.value}
                    onChange={(e) => updateCondition(group.id, cond.id, { value: e.target.value })}
                    style={s.input}
                    placeholder={t('filter.conditionValuePlaceholder')}
                    aria-label={t('filter.valueAriaLabel')}
                  />
                )}
                <button
                  type="button"
                  onClick={() => removeCondition(group.id, cond.id)}
                  style={s.removeBtn}
                  aria-label={t('filter.removeConditionAriaLabel')}
                >
                  ×
                </button>
              </div>
            );
          })}

          <button type="button" onClick={() => addCondition(group.id)} style={s.addCondBtn}>
            {t('filter.addCondition')}
          </button>
        </div>
      ))}
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  root: { display: 'flex', flexDirection: 'column', gap: 10 },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 13, fontWeight: 600 },
  hint: { fontSize: 12, color: 'var(--color-muted)', margin: 0 },
  group: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 10,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    background: 'var(--color-surface)',
  },
  groupHeader: { display: 'flex', alignItems: 'center', gap: 8 },
  groupLabel: { fontSize: 12, color: 'var(--color-muted)', flex: 1 },
  opBtn: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '2px 8px',
    fontSize: 11,
    fontWeight: 700,
    cursor: 'pointer',
    minWidth: 36,
  },
  condRow: { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' },
  select: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '4px 6px',
    fontSize: 12,
    background: 'var(--color-bg)',
    minWidth: 90,
  },
  selectNarrow: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '4px 4px',
    fontSize: 12,
    background: 'var(--color-bg)',
  },
  input: {
    flex: 1,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '4px 8px',
    fontSize: 12,
    minWidth: 80,
  },
  removeBtn: {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    color: 'var(--color-muted)',
    fontSize: 16,
    padding: 0,
    lineHeight: 1,
  },
  addCondBtn: {
    background: 'none',
    border: '1px dashed var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '3px 10px',
    fontSize: 12,
    cursor: 'pointer',
    color: 'var(--color-muted)',
    width: 'fit-content',
  },
  addGroupBtn: {
    background: 'none',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '4px 12px',
    fontSize: 12,
    cursor: 'pointer',
  },
};
