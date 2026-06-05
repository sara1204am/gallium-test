'use client';

import { useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';
import { Segment } from '@/components/databrowser-ui';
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
              <Segment
                value={group.operator}
                onChange={() => toggleOperator(group.id)}
                options={[
                  { value: 'AND', label: 'AND' },
                  { value: 'OR', label: 'OR' },
                ]}
                ariaLabel={t('filter.toggleOperatorTitle')}
              />
              <span style={s.groupLabel}>
                {t('filter.groupLabel', { number: gi + 1 })}
                {' — '}
                {group.operator === 'AND' ? t('filter.matchAll') : t('filter.matchAny')}
              </span>
              <button
                type="button"
                onClick={() => removeGroup(group.id)}
                className="g-iconbtn"
                title={t('filter.removeGroupAriaLabel')}
                aria-label={t('filter.removeGroupAriaLabel')}
              >
                <span className="pi pi-trash" aria-hidden="true" />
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
                      className="g-select"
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
                      className="g-select"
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
                        className="g-select"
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
                        className="g-input"
                        style={s.value}
                        placeholder={t('filter.conditionValuePlaceholder')}
                        aria-label={t('filter.valueAriaLabel')}
                      />
                    )}

                    <button
                      type="button"
                      onClick={() => removeCondition(group.id, cond.id)}
                      className="g-iconbtn"
                      title={t('filter.removeConditionAriaLabel')}
                      aria-label={t('filter.removeConditionAriaLabel')}
                    >
                      <span className="pi pi-times" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}

              {/* Add condition + AI suggest */}
              <div style={s.condActions}>
                <button type="button" onClick={() => addCondition(group.id)} className="g-btn g-btn-sm g-btn-text">
                  <span className="pi pi-plus" style={{ fontSize: 11 }} aria-hidden="true" />
                  {t('filter.addCondition')}
                </button>
                {canSuggest && (
                  <button
                    type="button"
                    onClick={() => void onSuggest?.()}
                    disabled={suggesting}
                    className="g-btn g-btn-sm g-btn-text"
                    style={{ marginInlineStart: 'auto', color: 'var(--g-primary)' }}
                    aria-busy={suggesting}
                  >
                    <span
                      className={suggesting ? 'pi pi-spin pi-spinner' : 'pi pi-sparkles'}
                      style={{ fontSize: 11, marginInlineEnd: 5 }}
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
        <button type="button" onClick={addGroup} className="g-btn g-btn-sm g-btn-secondary">
          <span className="pi pi-plus" style={{ fontSize: 11 }} aria-hidden="true" />
          {t('filter.addGroup')}
        </button>
      </div>
    </div>
  );
}

const s: Record<string, CSSProperties> = {
  root: { display: 'flex', flexDirection: 'column', gap: 12 },

  empty: { padding: '24px 0', textAlign: 'center', color: 'var(--g-muted)' },
  emptyIcon: { fontSize: 28, display: 'block', marginBottom: 10, opacity: 0.3 },
  emptyText: { margin: 0, fontSize: 13 },

  groups: { display: 'flex', flexDirection: 'column', gap: 12 },
  group: {
    border: '1px solid var(--g-border)',
    borderRadius: 12,
    overflow: 'hidden',
    background: 'var(--g-surface-2)',
  },
  groupHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '10px 12px',
    borderBottom: '1px solid var(--g-border)',
  },
  groupLabel: { fontSize: 12, color: 'var(--g-muted)', flex: 1 },

  conds: { padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 },
  condRow: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  leadOp: {
    fontSize: 11,
    color: 'var(--g-muted)',
    width: 34,
    textAlign: 'center',
    flexShrink: 0,
    fontWeight: 600,
  },
  leadOpSpacer: { width: 34, flexShrink: 0 },

  select: { minWidth: 120, flex: '0 0 auto' },
  selectNarrow: { minWidth: 110, flex: '0 0 auto' },
  value: { flex: 1, minWidth: 80 },

  condActions: { display: 'flex', gap: 8, alignItems: 'center', marginTop: 2 },

  addGroupWrap: { marginTop: 0 },
};
