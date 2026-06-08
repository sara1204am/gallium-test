'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Dropdown } from 'primereact/dropdown';
import { revertHistory } from '@/lib/api/translations';
import { Btn } from '../_components/ui';
import { EmptyState } from '../_components/empty-states/EmptyState';
import { useTranslationsToast } from '../_hooks/useTranslationsToast';

interface HistoryRow {
  id: string;
  date: string;
  keyId: string;
  keyPath: string | null;
  language: string | null;
  languageCode: string | null;
  previousValue: string | null;
  newValue: string | null;
  changedBy: string;
  changeType: string;
  versionId: string | null;
}

export interface HistoryClientProps {
  initialRows: HistoryRow[];
  initialTotal: number;
  languages: Array<{ code: string; name: string }>;
  changeTypes: string[];
  activeFilters: { range: string; lang: string; type: string };
}

const CHANGE_COLORS: Record<string, { bg: string; color: string }> = {
  CREATE: { bg: '#f0fdf4', color: '#15803d' },
  UPDATE: { bg: '#eff6ff', color: '#1d4ed8' },
  DELETE: { bg: '#fef2f2', color: '#b91c1c' },
  IMPORT: { bg: '#f0fdf4', color: '#15803d' },
  AI_GENERATED: { bg: '#faf5ff', color: '#6d28d9' },
  REVERT: { bg: '#fff7ed', color: '#9a3412' },
  PUBLISH: { bg: '#fefce8', color: '#854d0e' },
  RESTORE: { bg: '#f0fdf4', color: '#15803d' },
};

function ChangeTypeBadge({ type, label }: { type: string; label: string }) {
  const cfg = CHANGE_COLORS[type] ?? { bg: '#f9fafb', color: '#6b7280' };
  return (
    <span
      style={{
        display: 'inline-block',
        background: cfg.bg,
        color: cfg.color,
        fontSize: 10,
        fontWeight: 700,
        letterSpacing: '0.04em',
        padding: '2px 7px',
        borderRadius: 4,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </span>
  );
}

export function HistoryClient({ initialRows, initialTotal, languages, changeTypes, activeFilters }: HistoryClientProps) {
  const router = useRouter();
  const t = useTranslations('translationManager.history');
  const toastRef = useTranslationsToast();
  const [rows] = useState(initialRows);
  const [isPending, startTransition] = useTransition();

  const rangeOptions = [
    { label: t('range.all'), value: 'all' },
    { label: t('range.24h'), value: '24h' },
    { label: t('range.7d'), value: '7d' },
    { label: t('range.30d'), value: '30d' },
  ];
  const langOptions = [
    { label: t('filter.allLanguages'), value: 'all' },
    ...languages.map((l) => ({ label: l.name, value: l.code })),
  ];
  const typeOptions = [
    { label: t('filter.allTypes'), value: 'all' },
    ...changeTypes.map((ct) => ({ label: t(`changeType.${ct}`), value: ct })),
  ];

  const hasFilters = activeFilters.range !== 'all' || activeFilters.lang !== 'all' || activeFilters.type !== 'all';

  const applyFilter = (next: Partial<{ range: string; lang: string; type: string }>) => {
    const merged = { ...activeFilters, ...next };
    const params = new URLSearchParams();
    if (merged.range !== 'all') params.set('range', merged.range);
    if (merged.lang !== 'all') params.set('lang', merged.lang);
    if (merged.type !== 'all') params.set('type', merged.type);
    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `?${qs}` : '?');
    });
  };

  const clearFilters = () => {
    startTransition(() => {
      router.push('?');
    });
  };

  const onRevert = async (id: string) => {
    try {
      await revertHistory(id);
      toastRef.current?.show({ severity: 'success', summary: t('toast.reverted'), detail: t('toast.revertedDetail'), life: 3000 });
      router.refresh();
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: t('toast.revertFailed'), detail: e instanceof Error ? e.message : t('toast.unknown'), life: 4000 });
    }
  };

  const canRevert = (h: HistoryRow) =>
    ['UPDATE', 'CREATE'].includes(h.changeType) && h.previousValue !== null && h.languageCode !== null;

  return (
    <div style={{ padding: 24, maxWidth: 1000, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <header>
        <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--tm-text)', margin: 0 }}>{t('title')}</h2>
        <p style={{ fontSize: 13, color: 'var(--tm-text-3)', margin: '4px 0 0' }}>{t('subtitle')}</p>
      </header>

      {/* Filters */}
      <div
        className="tm-action-row"
        style={{
          display: 'flex',
          gap: 12,
          flexWrap: 'wrap',
          alignItems: 'center',
          padding: '12px 16px',
          background: '#fff',
          border: '1px solid var(--tm-border)',
          borderRadius: 8,
          opacity: isPending ? 0.6 : 1,
        }}
      >
        <FilterField label={t('filter.dateRange')}>
          <Dropdown value={activeFilters.range} options={rangeOptions} onChange={(e) => applyFilter({ range: e.value })} aria-label={t('filter.dateRange')} style={{ minWidth: 150 }} />
        </FilterField>
        <FilterField label={t('filter.language')}>
          <Dropdown value={activeFilters.lang} options={langOptions} onChange={(e) => applyFilter({ lang: e.value })} aria-label={t('filter.language')} style={{ minWidth: 150 }} />
        </FilterField>
        <FilterField label={t('filter.changeType')}>
          <Dropdown value={activeFilters.type} options={typeOptions} onChange={(e) => applyFilter({ type: e.value })} aria-label={t('filter.changeType')} style={{ minWidth: 150 }} />
        </FilterField>
        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--tm-accent)', border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'var(--tm-font)' }}
          >
            {t('filter.clear')}
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon="clock"
          title={hasFilters ? t('emptyFiltered.title') : t('empty.title')}
          message={hasFilters ? t('emptyFiltered.message') : t('empty.message')}
          action={
            hasFilters ? (
              <Btn variant="outline" onClick={clearFilters}>
                {t('filter.clear')}
              </Btn>
            ) : undefined
          }
        />
      ) : (
        <section style={{ background: '#fff', border: '1px solid var(--tm-border)', borderRadius: 10, overflow: 'hidden' }}>
          <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--tm-border-light)', fontSize: 12, color: 'var(--tm-text-3)' }}>
            {t('entries', { count: initialTotal })}
          </div>
          {/* Desktop table */}
          <div className="tm-table-desktop tm-hscroll">
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 860 }}>
              <thead style={{ background: '#fafbfd' }}>
                <tr>
                  <Th>{t('col.date')}</Th>
                  <Th>{t('col.type')}</Th>
                  <Th>{t('col.key')}</Th>
                  <Th>{t('col.language')}</Th>
                  <Th>{t('col.change')}</Th>
                  <Th>{t('col.by')}</Th>
                  <Th>{t('col.actions')}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((h) => (
                  <tr key={h.id} style={{ borderTop: '1px solid var(--tm-border-light)' }}>
                    <Td style={{ fontSize: 12, color: 'var(--tm-text-3)', whiteSpace: 'nowrap' }}>{new Date(h.date).toLocaleString()}</Td>
                    <Td>
                      <ChangeTypeBadge type={h.changeType} label={t(`changeType.${h.changeType}`)} />
                    </Td>
                    <Td style={{ fontFamily: 'var(--tm-mono)', fontSize: 12, maxWidth: 220, overflowWrap: 'anywhere' }}>{h.keyPath ?? '—'}</Td>
                    <Td>{h.language ?? '—'}</Td>
                    <Td style={{ fontSize: 12, maxWidth: 320 }}>
                      {h.previousValue && (
                        <span style={{ textDecoration: 'line-through', color: '#dc2626', overflowWrap: 'anywhere' }}>{h.previousValue}</span>
                      )}
                      {h.newValue && <span style={{ color: '#16a34a', marginLeft: 6, overflowWrap: 'anywhere' }}>→ {h.newValue}</span>}
                    </Td>
                    <Td>{h.changedBy}</Td>
                    <Td>
                      {canRevert(h) && (
                        <Btn variant="ghost" size="sm" icon="undo" onClick={() => void onRevert(h.id)}>
                          {t('revert')}
                        </Btn>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="tm-table-mobile-cards">
            <div className="tm-card-list">
              {rows.map((h) => (
                <div key={h.id} className="tm-card">
                  <div className="tm-card-row">
                    <ChangeTypeBadge type={h.changeType} label={t(`changeType.${h.changeType}`)} />
                    <span style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>{new Date(h.date).toLocaleString()}</span>
                  </div>
                  <div style={{ fontFamily: 'var(--tm-mono)', fontSize: 12, overflowWrap: 'anywhere' }}>{h.keyPath ?? '—'}</div>
                  <div style={{ fontSize: 12 }}>
                    {h.previousValue && <span style={{ textDecoration: 'line-through', color: '#dc2626', overflowWrap: 'anywhere' }}>{h.previousValue}</span>}
                    {h.newValue && <span style={{ color: '#16a34a', marginLeft: 6, overflowWrap: 'anywhere' }}>→ {h.newValue}</span>}
                  </div>
                  <div className="tm-card-row">
                    <span style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>{`${h.language ?? '—'} · ${h.changedBy}`}</span>
                    {canRevert(h) && (
                      <Btn variant="ghost" size="sm" icon="undo" onClick={() => void onRevert(h.id)}>
                        {t('revert')}
                      </Btn>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <span style={{ fontSize: 12, color: 'var(--tm-text-3)', whiteSpace: 'nowrap' }}>{label}:</span>
      {children}
    </div>
  );
}

const Th = ({ children }: { children: React.ReactNode }) => (
  <th
    style={{
      textAlign: 'left',
      padding: '10px 16px',
      fontSize: 11,
      fontWeight: 600,
      color: 'var(--tm-text-3)',
      letterSpacing: '0.05em',
      textTransform: 'uppercase',
      whiteSpace: 'nowrap',
    }}
  >
    {children}
  </th>
);

const Td = ({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) => (
  <td style={{ padding: '12px 16px', fontSize: 13, color: 'var(--tm-text)', verticalAlign: 'middle', ...style }}>{children}</td>
);
