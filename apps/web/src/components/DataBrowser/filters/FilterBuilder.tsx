'use client';

import { useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';
import { IconButton, Segment } from '@/components/databrowser-ui';
import type { BrowserColumn, FilterCondition, FilterGroup, FilterOp, Row } from '../types';

interface Props<R extends Row> {
  columns: BrowserColumn<R>[];
  groups: FilterGroup[];
  onChange: (groups: FilterGroup[]) => void;
}

type ColumnFilterType = NonNullable<BrowserColumn['filterType']>;

/**
 * Type-dependent operator lists, mapped onto the repo `FilterOp` union.
 * Mirrors the prototype's `opsFor`:
 *   number / date-range → is / ≥ / ≤
 *   select (enum)       → is / is not
 *   text / other        → contains / is / is not
 */
function opsFor(filterType: ColumnFilterType | undefined): { value: FilterOp; label: string }[] {
  if (filterType === 'number' || filterType === 'date-range') {
    return [
      { value: 'eq', label: 'is' },
      { value: 'gte', label: '≥' },
      { value: 'lte', label: '≤' },
    ];
  }
  if (filterType === 'select' || filterType === 'boolean') {
    return [
      { value: 'eq', label: 'is' },
      { value: 'neq', label: 'is not' },
    ];
  }
  return [
    { value: 'contains', label: 'contains' },
    { value: 'eq', label: 'is' },
    { value: 'neq', label: 'is not' },
  ];
}

export function FilterBuilder<R extends Row>({ columns, groups, onChange }: Props<R>) {
  const t = useTranslations('dataBrowser');
  const firstField = columns[0]?.key ?? '';
  const firstOp = opsFor(columns[0]?.filterType)[0]?.value ?? 'contains';

  // A condition is "complete" once it has a non-empty value. New conditions/
  // groups are blocked while any existing condition is still empty, so the user
  // fills the current one before adding another (empties are dropped on Apply).
  const isComplete = (c: FilterCondition) => c.value.trim() !== '';
  const groupIncomplete = (g: FilterGroup) => g.conditions.some((c) => !isComplete(c));
  const anyIncomplete = groups.some(groupIncomplete);

  function newCondition(): FilterCondition {
    return { id: crypto.randomUUID(), field: firstField, op: firstOp, value: '' };
  }

  function addGroup() {
    onChange([...groups, { id: crypto.randomUUID(), operator: 'AND', conditions: [newCondition()] }]);
  }

  function removeGroup(gid: string) {
    onChange(groups.filter((g) => g.id !== gid));
  }

  function addCondition(gid: string) {
    onChange(
      groups.map((g) => (g.id === gid ? { ...g, conditions: [...g.conditions, newCondition()] } : g)),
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

  function changeField(gid: string, cid: string, field: string) {
    const nextType = columns.find((c) => c.key === field)?.filterType;
    const nextOp = opsFor(nextType)[0]?.value ?? 'contains';
    updateCondition(gid, cid, { field, op: nextOp, value: '' });
  }

  function setOperator(gid: string, operator: FilterGroup['operator']) {
    onChange(groups.map((g) => (g.id === gid ? { ...g, operator } : g)));
  }

  return (
    <div style={s.root}>
      {groups.map((group) => (
        <div key={group.id} style={s.group}>
          <div style={s.groupHeader}>
            <Segment
              value={group.operator}
              onChange={(v) => setOperator(group.id, v)}
              options={[
                { value: 'AND', label: 'AND' },
                { value: 'OR', label: 'OR' },
              ]}
              ariaLabel={t('filter.toggleOperatorTitle')}
            />
            <span style={s.groupLabel}>
              {group.operator === 'AND' ? t('filter.matchAll') : t('filter.matchAny')}
            </span>
            <span style={s.spacer} aria-hidden="true" />
            {groups.length > 1 && (
              <IconButton
                icon="trash"
                title={t('filter.removeGroupAriaLabel')}
                onClick={() => removeGroup(group.id)}
              />
            )}
          </div>

          <div style={s.conds}>
            {group.conditions.map((cond) => {
              const column = columns.find((c) => c.key === cond.field);
              const filterType = column?.filterType;
              return (
                <div key={cond.id} style={s.condRow}>
                  <select
                    value={cond.field}
                    onChange={(e) => changeField(group.id, cond.id, e.target.value)}
                    className="g-select"
                    style={s.field}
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
                      updateCondition(group.id, cond.id, { op: e.target.value as FilterOp })
                    }
                    className="g-select"
                    style={s.op}
                    aria-label={t('filter.operatorAriaLabel')}
                  >
                    {opsFor(filterType).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>

                  {filterType === 'select' || filterType === 'boolean' ? (
                    <select
                      value={cond.value}
                      onChange={(e) => updateCondition(group.id, cond.id, { value: e.target.value })}
                      className="g-select"
                      style={s.value}
                      aria-label={t('filter.valueAriaLabel')}
                    >
                      <option value="">{t('filterSelectAll')}</option>
                      {(column?.filterOptions ?? []).map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={
                        filterType === 'number' ? 'number' : filterType === 'date-range' ? 'date' : 'text'
                      }
                      value={cond.value}
                      onChange={(e) => updateCondition(group.id, cond.id, { value: e.target.value })}
                      className="g-input"
                      style={s.value}
                      placeholder={t('filter.conditionValuePlaceholder')}
                      aria-label={t('filter.valueAriaLabel')}
                    />
                  )}

                  <IconButton
                    icon="x"
                    title={t('filter.removeConditionAriaLabel')}
                    onClick={() => removeCondition(group.id, cond.id)}
                  />
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => addCondition(group.id)}
            className="g-btn g-btn-sm g-btn-text"
            style={s.addCondition}
            disabled={groupIncomplete(group)}
          >
            <span className="pi pi-plus" style={s.btnIcon} aria-hidden="true" />
            {t('filter.addCondition')}
          </button>
        </div>
      ))}

      <button type="button" onClick={addGroup} className="g-btn g-btn-text" style={s.addGroup} disabled={anyIncomplete}>
        <span className="pi pi-plus" style={s.btnIcon} aria-hidden="true" />
        {t('filter.addGroup')}
      </button>

      {anyIncomplete && (
        <p style={s.hint}>{t('filter.completePrevious')}</p>
      )}
    </div>
  );
}

const s: Record<string, CSSProperties> = {
  root: { display: 'flex', flexDirection: 'column', gap: 14 },

  group: {
    border: '1px solid var(--g-border)',
    borderRadius: 12,
    padding: 13,
    background: 'var(--g-surface-2)',
  },
  groupHeader: { display: 'flex', alignItems: 'center', gap: 10, marginBlockEnd: 10 },
  groupLabel: { fontSize: 12, color: 'var(--g-muted)' },
  spacer: { flex: '1 1 auto' },

  conds: { display: 'flex', flexDirection: 'column', gap: 8 },
  condRow: { display: 'flex', gap: 8, alignItems: 'center' },
  field: { flex: '1.3 1 0', minInlineSize: 120 },
  op: { flex: '0 0 auto', inlineSize: 124 },
  value: { flex: '1 1 0', minInlineSize: 120 },

  addCondition: { marginBlockStart: 9 },
  addGroup: { alignSelf: 'flex-start' },
  hint: { margin: 0, fontSize: 12, color: 'var(--g-muted)' },
  btnIcon: { fontSize: 11, marginInlineEnd: 5 },
};
