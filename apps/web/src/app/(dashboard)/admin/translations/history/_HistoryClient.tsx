'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Dropdown } from 'primereact/dropdown';
import { revertHistory } from '@/lib/api/translations';
import { Btn, Icon } from '../_components/ui';
import { EmptyState } from '../_components/empty-states/EmptyState';
import { useTranslationsToast } from '../_hooks/useTranslationsToast';

interface HistoryRow {
  id: string;
  date: string;
  // Null for global events (PUBLISH, RESTORE) that are not tied to a single key.
  keyId: string | null;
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

// Per-type colour map aligned to the prototype `typeMeta` (secondary.jsx lines
// 61–70): CREATE→success, UPDATE→info, DELETE→danger, IMPORT→accent,
// AI_GENERATED→ai, REVERT→warning, PUBLISH→publish, RESTORE→neutral.
const TYPE_META: Record<string, { c: string; bg: string }> = {
  CREATE: { c: 'var(--tm-success)', bg: 'var(--tm-success-light)' },
  UPDATE: { c: 'var(--tm-info)', bg: 'var(--tm-info-light)' },
  DELETE: { c: 'var(--tm-danger)', bg: 'var(--tm-danger-light)' },
  IMPORT: { c: 'var(--tm-accent)', bg: 'var(--tm-accent-light)' },
  AI_GENERATED: { c: 'var(--tm-ai)', bg: 'var(--tm-ai-light)' },
  REVERT: { c: 'var(--tm-warning)', bg: 'var(--tm-warning-light)' },
  PUBLISH: { c: 'var(--tm-publish)', bg: 'var(--tm-publish-light)' },
  RESTORE: { c: 'var(--tm-text-2)', bg: 'var(--tm-border-light)' },
};

function ChangeTypeBadge({ type, label }: { type: string; label: string }) {
  const m = TYPE_META[type] ?? { c: 'var(--tm-text-2)', bg: 'var(--tm-border-light)' };
  return (
    <span
      style={{
        padding: '3px 9px',
        borderRadius: 6,
        fontSize: 10.5,
        fontWeight: 700,
        letterSpacing: '0.03em',
        color: m.c,
        background: m.bg,
        minWidth: 92,
        textAlign: 'center',
        whiteSpace: 'nowrap',
        flexShrink: 0,
      }}
    >
      {label}
    </span>
  );
}

export function HistoryClient({
  initialRows,
  initialTotal,
  languages,
  changeTypes,
  activeFilters,
}: HistoryClientProps) {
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
  // Type chips, prototype order (secondary.jsx line 72): all first, then the
  // per-type chips. Only types the server actually returns are offered.
  const TYPE_ORDER = [
    'CREATE',
    'UPDATE',
    'AI_GENERATED',
    'IMPORT',
    'PUBLISH',
    'DELETE',
    'REVERT',
    'RESTORE',
  ];
  const typeChips = ['all', ...TYPE_ORDER.filter((ct) => changeTypes.includes(ct))];

  const hasFilters =
    activeFilters.range !== 'all' || activeFilters.lang !== 'all' || activeFilters.type !== 'all';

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
      toastRef.current?.show({
        severity: 'success',
        summary: t('toast.reverted'),
        detail: t('toast.revertedDetail'),
        life: 3000,
      });
      router.refresh();
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('toast.revertFailed'),
        detail: e instanceof Error ? e.message : t('toast.unknown'),
        life: 4000,
      });
    }
  };

  const canRevert = (h: HistoryRow) =>
    ['UPDATE', 'CREATE'].includes(h.changeType) &&
    h.previousValue !== null &&
    h.languageCode !== null;

  // Relative timestamp (prototype `timeAgo`, secondary.jsx lines 3–9) using the
  // real change date and localized labels — no fixed clock, no hardcoded text.
  const timeAgo = (iso: string) => {
    const d = new Date(iso);
    const days = Math.round((Date.now() - d.getTime()) / 86400000);
    if (days <= 0) return t('timeAgo.today');
    if (days === 1) return t('timeAgo.yesterday');
    return t('timeAgo.daysAgo', { days });
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        flex: 1,
        minHeight: 0,
        width: '100%',
      }}
    >
      <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--tm-text)' }}>
            {t('title')}
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--tm-text-2)' }}>
            {t('subtitle')}
          </p>
        </div>

        {/* Type filter chips (prototype) + range/language dropdowns (real data flow) */}
        <div
          className="tm-action-row"
          style={{
            display: 'flex',
            gap: 12,
            flexWrap: 'wrap',
            alignItems: 'center',
            opacity: isPending ? 0.6 : 1,
          }}
        >
        <div
          className="tm-scroll"
          style={{
            display: 'flex',
            gap: 6,
            overflowX: 'auto',
            paddingBottom: 2,
            flex: 1,
            minWidth: 0,
          }}
        >
          {typeChips.map((ct) => {
            const active = activeFilters.type === ct;
            return (
              <button
                key={ct}
                type="button"
                className="tm-reset-btn"
                onClick={() => applyFilter({ type: ct })}
                aria-pressed={active}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '4px 11px',
                  borderRadius: 7,
                  fontSize: 12,
                  fontWeight: 500,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  color: active ? 'var(--tm-accent)' : 'var(--tm-text-2)',
                  background: active ? 'var(--tm-accent-light)' : 'var(--tm-surface-2)',
                  border: `1px solid ${active ? 'transparent' : 'var(--tm-border)'}`,
                  fontFamily: 'var(--tm-font)',
                }}
              >
                {ct === 'all' ? t('filter.allTypes') : t(`changeType.${ct}`)}
              </button>
            );
          })}
        </div>
        <Dropdown
          value={activeFilters.range}
          options={rangeOptions}
          onChange={(e) => applyFilter({ range: e.value })}
          aria-label={t('filter.dateRange')}
          style={{ minWidth: 150 }}
        />
        <Dropdown
          value={activeFilters.lang}
          options={langOptions}
          onChange={(e) => applyFilter({ lang: e.value })}
          aria-label={t('filter.language')}
          style={{ minWidth: 150 }}
        />
        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            style={{
              fontSize: 12,
              color: 'var(--tm-accent)',
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              fontFamily: 'var(--tm-font)',
            }}
          >
            {t('filter.clear')}
          </button>
        )}
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon="history"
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
        <div
          style={{
            background: 'var(--tm-surface)',
            border: '1px solid var(--tm-border)',
            borderRadius: 14,
            boxShadow: 'var(--tm-sh-sm)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
          }}
        >
          <div
            className="tm-list-head"
            style={{
              display: 'grid',
              gridTemplateColumns: '110px minmax(160px, 1fr) 140px 90px 32px',
              gap: 14,
              padding: '11px 18px',
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              color: 'var(--tm-text-3)',
            }}
          >
            <span>{t('col.type')}</span>
            <span>{t('col.change')}</span>
            <span>{t('col.by')}</span>
            <span>{t('col.date')}</span>
            <span />
          </div>
          <div
            style={{
              padding: '10px 18px',
              borderBottom: '1px solid var(--tm-border-light)',
              fontSize: 12,
              color: 'var(--tm-text-3)',
            }}
          >
            {t('entries', { count: initialTotal })}
          </div>
          <div className="tm-scroll" style={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
            {rows.map((h, i) => {
              const isGlobal = !h.keyPath;
              return (
                <div
                  key={h.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '110px minmax(160px, 1fr) 140px 90px 32px',
                    gap: 14,
                    alignItems: 'center',
                    padding: '14px 18px',
                    borderBottom: i < rows.length - 1 ? '1px solid var(--tm-border-light)' : 'none',
                    flexWrap: 'wrap',
                  }}
                >
                <ChangeTypeBadge type={h.changeType} label={t(`changeType.${h.changeType}`)} />
                <div style={{ minWidth: 0 }}>
                  {isGlobal ? (
                    <div
                      style={{
                        fontSize: 13,
                        color: 'var(--tm-text)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 7,
                        flexWrap: 'wrap',
                      }}
                    >
                      {(h.previousValue || h.newValue) && (
                        <span
                          style={{
                            fontFamily: 'var(--tm-mono)',
                            fontSize: 12,
                            color: 'var(--tm-text-3)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          {h.previousValue && <span>{h.previousValue}</span>}
                          {h.newValue && (
                            <>
                              <Icon name="arrowRight" size={11} color="var(--tm-text-3)" />
                              <span>{h.newValue}</span>
                            </>
                          )}
                        </span>
                      )}
                    </div>
                  ) : (
                    <>
                      <div
                        style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
                      >
                        <span
                          style={{
                            fontFamily: 'var(--tm-mono)',
                            fontSize: 12.5,
                            color: 'var(--tm-text)',
                            overflowWrap: 'anywhere',
                          }}
                        >
                          {h.keyPath}
                        </span>
                        {h.language && (
                          <span
                            style={{
                              fontFamily: 'var(--tm-mono)',
                              fontSize: 10,
                              padding: '1px 5px',
                              borderRadius: 4,
                              background: 'var(--tm-border-light)',
                              color: 'var(--tm-text-2)',
                            }}
                          >
                            {h.language}
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          fontSize: 12.5,
                          marginTop: 3,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 7,
                          minWidth: 0,
                          flexWrap: 'wrap',
                        }}
                      >
                        {h.previousValue && (
                          <span
                            style={{
                              color: 'var(--tm-danger)',
                              textDecoration: 'line-through',
                              opacity: 0.65,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              maxWidth: 200,
                            }}
                          >
                            {h.previousValue}
                          </span>
                        )}
                        {h.newValue && (
                          <>
                            <Icon name="arrowRight" size={11} color="var(--tm-text-3)" />
                            <span
                              style={{
                                color: 'var(--tm-text-2)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                maxWidth: 240,
                              }}
                            >
                              {h.newValue}
                            </span>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: 'var(--tm-text-2)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  {h.changeType === 'AI_GENERATED' && (
                    <Icon name="sparkles" size={12} color="var(--tm-ai)" />
                  )}
                  {h.changedBy}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--tm-text-3)' }}>
                  {timeAgo(h.date)}
                </div>
                <div>
                  {canRevert(h) && (
                    <Btn
                      variant="ghost"
                      size="sm"
                      icon="undo"
                      onClick={() => void onRevert(h.id)}
                      title={t('revert')}
                      aria-label={t('revert')}
                    />
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}
    </div>
  );
}
