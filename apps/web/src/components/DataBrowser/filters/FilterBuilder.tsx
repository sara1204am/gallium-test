'use client';

import { useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';
import type { BrowserColumn, FilterCondition, FilterGroup, Row } from '../types';

interface Props<R extends Row> {
  columns: BrowserColumn<R>[];
  groups: FilterGroup[];
  onChange: (groups: FilterGroup[]) => void;
  /**
   * Optional AI assist. When provided and there are at least two conditions,
   * a "Suggest with AI" button appears that asks the model for complementary
   * conditions (wired to the filter-extend endpoint by the orchestrator).
   */
  onSuggest?: () => void | Promise<void>;
  /** Busy flag for the in-flight suggestion request. */
  suggesting?: boolean;
}

// Operator list + labels per the design source of truth (db-filter-builder.jsx §7).
const OPS: { value: FilterCondition['op']; label: string }[] = [
  { value: 'contains', label: 'contains' },
  { value: 'not_contains', label: 'not contains' },
  { value: 'eq', label: 'equals' },
  { value: 'neq', label: 'not equals' },
  { value: 'gt', label: '>' },
  { value: 'lt', label: '<' },
  { value: 'gte', label: '≥' },
  { value: 'lte', label: '≤' },
];

export function FilterBuilder<R extends Row>({ columns, groups, onChange, onSuggest, suggesting }: Props<R>) {
  const t = useTranslations('dataBrowser');
  const totalConditions = groups.reduce((n, g) => n + g.conditions.length, 0);
  const canSuggest = !!onSuggest && totalConditions >= 2;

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
      {/* Empty-state hint */}
      {groups.length === 0 && (
        <div style={s.empty}>
          <span className="pi pi-filter" style={s.emptyIcon} aria-hidden="true" />
          <p style={s.emptyText}>{t('filter.noGroupsHint')}</p>
        </div>
      )}

      {/* Filter groups */}
      <div style={s.groups}>
        {groups.map((group, gi) => (
          <div key={group.id} style={s.group}>
            {/* Group header */}
            <div style={s.groupHeader}>
              <button
                type="button"
                onClick={() => toggleOperator(group.id)}
                style={{
                  ...s.opPill,
                  background: group.operator === 'AND' ? 'var(--color-primary)' : '#7c3aed',
                }}
                title={t('filter.toggleOperatorTitle')}
              >
                {group.operator}
              </button>
              <span style={s.groupLabel}>
                {t('filter.groupLabel', { number: gi + 1 })}
                {' — '}
                {group.operator === 'AND' ? t('filter.matchAll') : t('filter.matchAny')}
              </span>
              <button
                type="button"
                onClick={() => removeGroup(group.id)}
                style={s.removeBtn}
                aria-label={t('filter.removeGroupAriaLabel')}
              >
                ×
              </button>
            </div>

            {/* Conditions */}
            <div style={s.conds}>
              {group.conditions.map((cond, ci) => {
                const selectedColumn = columns.find((c) => c.key === cond.field);
                const filterType = selectedColumn?.filterType;
                return (
                  <div key={cond.id} style={s.condRow}>
                    {/* Leading operator label on rows after the first */}
                    {ci > 0 ? (
                      <span style={s.leadOp}>{group.operator}</span>
                    ) : (
                      <span style={s.leadOpSpacer} aria-hidden="true" />
                    )}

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

                    {filterType === 'select' ? (
                      <select
                        value={cond.value}
                        onChange={(e) => updateCondition(group.id, cond.id, { value: e.target.value })}
                        style={s.value}
                        aria-label={t('filter.valueAriaLabel')}
                      >
                        <option value="">{t('filterSelectAll')}</option>
                        {(selectedColumn?.filterOptions ?? selectedColumn?.editOptions ?? []).map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={filterType === 'number' ? 'number' : 'text'}
                        value={cond.value}
                        onChange={(e) => updateCondition(group.id, cond.id, { value: e.target.value })}
                        style={s.value}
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

              {/* Add condition + AI suggest */}
              <div style={s.condActions}>
                <button type="button" onClick={() => addCondition(group.id)} style={s.linkBtn}>
                  {t('filter.addCondition')}
                </button>
                {canSuggest && (
                  <button
                    type="button"
                    onClick={() => void onSuggest?.()}
                    disabled={suggesting}
                    style={{ ...s.suggestBtn, ...(suggesting ? s.suggestBtnBusy : null) }}
                    aria-busy={suggesting}
                  >
                    <span
                      className={suggesting ? 'pi pi-spin pi-spinner' : 'pi pi-sparkles'}
                      style={{ fontSize: 11, marginRight: 5 }}
                      aria-hidden="true"
                    />
                    {suggesting ? t('ai.thinking') : t('filter.suggestWithAi')}
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Add group */}
      <div style={s.addGroupWrap}>
        <button type="button" onClick={addGroup} style={s.addGroupBtn}>
          {t('filter.addGroup')}
        </button>
      </div>
    </div>
  );
}

const s: Record<string, CSSProperties> = {
  root: { display: 'flex', flexDirection: 'column', gap: 12 },

  empty: { padding: '24px 0', textAlign: 'center', color: 'var(--color-muted)' },
  emptyIcon: { fontSize: 28, display: 'block', marginBottom: 10, opacity: 0.3 },
  emptyText: { margin: 0, fontSize: 13 },

  groups: { display: 'flex', flexDirection: 'column', gap: 12 },
  group: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    overflow: 'hidden',
  },
  groupHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 12px',
    background: 'var(--color-surface-raised)',
    borderBottom: '1px solid var(--color-border)',
  },
  opPill: {
    fontWeight: 700,
    fontSize: 11,
    padding: '2px 10px',
    borderRadius: 20,
    cursor: 'pointer',
    border: 'none',
    color: '#fff',
    minWidth: 40,
  },
  groupLabel: { fontSize: 12, color: 'var(--color-muted)', flex: 1 },

  conds: { padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 },
  condRow: { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' },
  leadOp: {
    fontSize: 11,
    color: 'var(--color-muted)',
    width: 34,
    textAlign: 'center',
    flexShrink: 0,
    fontWeight: 600,
  },
  leadOpSpacer: { width: 34, flexShrink: 0 },

  select: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '4px 6px',
    fontSize: 12,
    background: 'var(--color-bg)',
    minWidth: 120,
    flex: '0 0 auto',
  },
  selectNarrow: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '4px 6px',
    fontSize: 12,
    background: 'var(--color-bg)',
    minWidth: 110,
    flex: '0 0 auto',
  },
  value: {
    flex: 1,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '4px 8px',
    fontSize: 12,
    background: 'var(--color-bg)',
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

  condActions: { display: 'flex', gap: 8, alignItems: 'center', marginTop: 2 },
  linkBtn: {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    color: 'var(--color-muted)',
    fontSize: 12,
    fontWeight: 600,
    padding: 0,
  },
  suggestBtn: {
    marginLeft: 'auto',
    display: 'inline-flex',
    alignItems: 'center',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    color: 'var(--color-primary)',
    fontSize: 12,
    fontWeight: 600,
    padding: 0,
  },
  suggestBtnBusy: { opacity: 0.6, cursor: 'wait' },

  addGroupWrap: { marginTop: 0 },
  addGroupBtn: {
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '4px 12px',
    fontSize: 12,
    cursor: 'pointer',
    color: 'var(--color-fg)',
  },
};
