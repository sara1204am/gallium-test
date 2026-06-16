'use client';

import { useTranslations } from 'next-intl';
import { useMemo, useRef, useState } from 'react';
import { useClickOutside } from '@/components/databrowser-ui';
import type { BrowserColumn, Row } from '../types';

// ─── ColumnHeaderFilter (FN9) ──────────────────────────────────────────────
// A `.g-th-filter` glyph that opens a `.g-popover`. Mirrors the prototype
// `ColumnHeaderFilter` in panels.jsx, retyped for the repo's `BrowserColumn`
// (`filterType` / `filterOptions`) instead of the prototype's `type` /
// `enumValues`. Standalone: imports only types + shared primitives.

interface RangeValue {
  from?: string;
  to?: string;
}

interface Props {
  column: BrowserColumn;
  value: unknown;
  onChange: (v: unknown) => void;
  rows: Row[];
}

function asRange(value: unknown): RangeValue {
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>;
    return {
      from: typeof v.from === 'string' ? v.from : '',
      to: typeof v.to === 'string' ? v.to : '',
    };
  }
  return { from: '', to: '' };
}

export function ColumnHeaderFilter({ column, value, onChange, rows }: Props) {
  const t = useTranslations('dataBrowser');
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement | null>(null);
  useClickOutside(wrap, () => setOpen(false), open);

  const isRange = column.filterType === 'number' || column.filterType === 'date-range';

  // Distinct values: enum-style `select`/`boolean` use the declared options;
  // everything else derives a deduped, sorted list from the visible rows.
  const distinct = useMemo<{ label: string; value: string }[]>(() => {
    if (column.filterType === 'select' || column.filterType === 'boolean') return column.filterOptions ?? [];
    const set = new Set<string>();
    for (const row of rows) {
      const raw = row[column.key];
      if (raw != null && raw !== '') set.add(String(raw));
    }
    return [...set].sort().map((v) => ({ label: v, value: v }));
  }, [rows, column.filterType, column.filterOptions, column.key]);

  const range = asRange(value);
  const active = isRange
    ? Boolean(range.from) || Boolean(range.to)
    : value != null && value !== '';

  const inputType = column.filterType === 'date-range' ? 'date' : 'number';

  return (
    <span className="g-menu-wrap" ref={wrap} style={{ display: 'inline-flex' }}>
      <button
        type="button"
        className={`g-th-filter${active ? ' active' : ''}`}
        style={{
          appearance: 'none',
          border: 'none',
          display: 'inline-grid',
          placeItems: 'center',
        }}
        title={t('colFilter.title', { column: column.header })}
        aria-label={t('colFilter.title', { column: column.header })}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <span className={`pi ${active ? 'pi-filter-fill' : 'pi-filter'}`} aria-hidden="true" />
      </button>

      {open && (
        <div className="g-popover" role="dialog" onClick={(e) => e.stopPropagation()}>
          <div className="g-popover-title">{t('colFilter.title', { column: column.header })}</div>

          {isRange ? (
            <div style={{ display: 'flex', gap: 8 }}>
              <div style={{ flex: 1 }}>
                <label className="g-field-label">{t('colFilter.from')}</label>
                <input
                  className="g-input"
                  type={inputType}
                  value={range.from ?? ''}
                  onChange={(e) => onChange({ ...range, from: e.target.value })}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="g-field-label">{t('colFilter.to')}</label>
                <input
                  className="g-input"
                  type={inputType}
                  value={range.to ?? ''}
                  onChange={(e) => onChange({ ...range, to: e.target.value })}
                />
              </div>
            </div>
          ) : distinct.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--g-muted)', padding: '6px 0' }}>
              {t('colFilter.noValues')}
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                maxBlockSize: 220,
                overflowY: 'auto',
              }}
            >
              <button
                type="button"
                className="g-menu-item"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
              >
                <span className="grow">{t('colFilter.all')}</span>
                {!active && <span className="pi pi-check check" aria-hidden="true" />}
              </button>
              {distinct.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  className="g-menu-item"
                  onClick={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                >
                  <span className="grow">{o.label}</span>
                  {value === o.value && <span className="pi pi-check check" aria-hidden="true" />}
                </button>
              ))}
            </div>
          )}

          {isRange && (
            <div
              style={{
                display: 'flex',
                gap: 8,
                marginBlockStart: 11,
                justifyContent: 'flex-end',
              }}
            >
              <button
                type="button"
                className="g-btn g-btn-sm g-btn-text"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
              >
                {t('colFilter.clear')}
              </button>
              <button
                type="button"
                className="g-btn g-btn-sm g-btn-primary"
                onClick={() => setOpen(false)}
              >
                {t('colFilter.apply')}
              </button>
            </div>
          )}
        </div>
      )}
    </span>
  );
}
