'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CoverageRing } from './CoverageRing';
import { CoverageBar, getCoverageColor, Icon, IconBtn, type IconName } from '../ui';
import { listKeys, listLanguages, listVersions } from '@/lib/api/translations';

const COLLAPSE_KEY = 'ga10_tm_coverage_collapsed';

interface LangSummary {
  code: string;
  name: string;
  flag: string | null;
  isBase: boolean;
  coverage: number;
}

interface DashboardData {
  totalKeys: number;
  globalCoverage: number;
  drafts: number;
  aiGenerated: number;
  needsReview: number;
  languages: LangSummary[];
}

export interface CompletionDashboardProps {
  onFilterClick?: (filter: string) => void;
}

/**
 * Coverage dashboard — single white card mirroring the prototype's
 * `CompletionDashboard` (translations_editor_v2/app/root.jsx lines 4-48):
 * overall coverage ring (size 76) + per-language CoverageBars with a base
 * chip, a divider, and a 2×2 grid of stat tiles. Reads
 * `/api/translations/languages` (coverage) + `/api/translations/keys`
 * (counts: total, drafts, needs-review).
 */
export function CompletionDashboard({ onFilterClick }: CompletionDashboardProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  // Collapsed by default — the panel only expands if the user previously
  // opened it (persisted as '0'). SSR + first client render both start
  // collapsed, so there's no expand-then-collapse flash for the default case.
  const [collapsed, setCollapsed] = useState(true);
  const t = useTranslations('translationManager.dashboard');

  // Hydrate the collapsed preference after mount, then persist on every toggle
  // — same pattern as the view-mode toggle.
  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage.getItem(COLLAPSE_KEY) === '0') {
      setCollapsed(false);
    }
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
      }
      return next;
    });
  }, []);

  useEffect(() => {
    let cancel = false;
    void (async () => {
      try {
        const [langsRes, keysRes, draftRes, reviewRes] = await Promise.all([
          listLanguages(),
          listKeys({ pageSize: 1 }),
          listKeys({ pageSize: 1, status: 'Draft' }),
          listKeys({ pageSize: 1, needsReview: true }),
        ]);
        if (cancel) return;
        const rawLangs = langsRes.languages;
        const langs: LangSummary[] = rawLangs.map((row) => ({
          code: row.language.code,
          name: row.language.name,
          flag: row.language.flag,
          isBase: row.language.isBase,
          coverage: row.coverage,
        }));
        const total = (keysRes.total ?? 0) as number;
        const coverage =
          langs.length > 0
            ? Math.round(langs.reduce((acc, l) => acc + l.coverage, 0) / langs.length)
            : 0;
        setData({
          totalKeys: total,
          globalCoverage: coverage,
          drafts: (draftRes.total ?? 0) as number,
          // INTEGRATION NOTE: the keys API exposes no AI-generated aggregate, so
          // this tile currently reuses the needs-review total. Replace with a
          // real `aiGenerated` count once the API provides one.
          aiGenerated: (reviewRes.total ?? 0) as number,
          needsReview: (reviewRes.total ?? 0) as number,
          languages: langs,
        });
      } catch {
        // Surface nothing on the dashboard if API is unavailable — the rest of
        // the page still loads.
      }
    })();
    return () => {
      cancel = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Collapsed: a slim one-line bar showing the headline coverage % plus an
  // expand affordance. Rendered regardless of load state so a hidden panel
  // never expands into the full skeleton.
  if (collapsed) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '10px 14px 10px 18px',
          background: 'var(--tm-surface)',
          border: '1px solid var(--tm-border)',
          borderRadius: 14,
          boxShadow: 'var(--tm-sh-sm)',
        }}
      >
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--tm-text-3)',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
          }}
        >
          {t('title')}
        </span>
        {data && (
          <>
            <span
              style={{
                fontSize: 14,
                fontWeight: 700,
                color: getCoverageColor(data.globalCoverage),
              }}
            >
              {data.globalCoverage}%
            </span>
            <span style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>
              {data.totalKeys.toLocaleString()} {t('totalKeysLabel')}
            </span>
          </>
        )}
        <div style={{ flex: 1 }} />
        <IconBtn
          name="chevronDown"
          size={16}
          color="var(--tm-text-2)"
          onClick={toggleCollapsed}
          title={t('show')}
          aria-label={t('show')}
        />
      </div>
    );
  }

  if (!data) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={t('loading')}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 28,
          padding: '18px 22px',
          background: 'var(--tm-surface)',
          border: '1px solid var(--tm-border)',
          borderRadius: 14,
          boxShadow: 'var(--tm-sh-sm)',
        }}
      >
        <div className="tm-skeleton" style={{ width: 76, height: 76, borderRadius: '50%' }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="tm-skeleton" style={{ width: 88, height: 10 }} />
          {Array.from({ length: 4 }).map((_, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div className="tm-skeleton" style={{ width: 22, height: 11 }} />
              <div className="tm-skeleton" style={{ width: 140, height: 6, borderRadius: 3 }} />
            </div>
          ))}
        </div>
        <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--tm-border-light)' }} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, auto)', gap: '16px 34px' }}>
          {Array.from({ length: 4 }).map((_, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              <div className="tm-skeleton" style={{ width: 38, height: 38, borderRadius: 10 }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="tm-skeleton" style={{ width: 48, height: 18 }} />
                <div className="tm-skeleton" style={{ width: 70, height: 10 }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const stats: Array<{
    key: string;
    label: string;
    value: number;
    icon: IconName;
    tone: string;
    filter?: string;
  }> = [
    {
      key: 'total',
      label: t('statTotalKeys'),
      value: data.totalKeys,
      icon: 'list',
      tone: 'var(--tm-text-2)',
    },
    {
      key: 'drafts',
      label: t('statDraftsPending'),
      value: data.drafts,
      icon: 'pencil',
      tone: 'var(--tm-warning)',
      filter: 'draft',
    },
    {
      key: 'ai',
      label: t('statAiGenerated'),
      value: data.aiGenerated,
      icon: 'sparkles',
      tone: 'var(--tm-ai)',
    },
    {
      key: 'review',
      label: t('statNeedsReview'),
      value: data.needsReview,
      icon: 'flag',
      tone: 'var(--tm-danger)',
      filter: 'needsReview',
    },
  ];

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 28,
        padding: '18px 22px',
        background: 'var(--tm-surface)',
        border: '1px solid var(--tm-border)',
        borderRadius: 14,
        boxShadow: 'var(--tm-sh-sm)',
        flexWrap: 'wrap',
      }}
    >
      {/* Left: overall ring + per-language coverage bars */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <CoverageRing pct={data.globalCoverage} size={76} label={t('overallLabel')} />
        <div>
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--tm-text-3)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}
          >
            {t('title')}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 8 }}>
            {data.languages.map((lang) => (
              <div key={lang.code} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  className="mono"
                  style={{
                    fontFamily: 'var(--tm-mono)',
                    fontSize: 12,
                    fontWeight: 600,
                    width: 22,
                    color: 'var(--tm-text-2)',
                  }}
                >
                  {lang.code}
                </span>
                <button
                  type="button"
                  onClick={() => !lang.isBase && onFilterClick?.(`missing_${lang.code}`)}
                  disabled={lang.isBase}
                  style={{
                    display: 'flex',
                    border: 'none',
                    background: 'none',
                    padding: 0,
                    cursor: lang.isBase ? 'default' : 'pointer',
                  }}
                >
                  <CoverageBar pct={lang.coverage} width={140} />
                </button>
                {lang.isBase && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '1px 7px',
                      borderRadius: 7,
                      fontSize: 10.5,
                      fontWeight: 500,
                      color: 'var(--tm-accent)',
                      background: 'var(--tm-accent-light)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {t('baseBadge')}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Divider */}
      <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--tm-border-light)' }} />

      {/* Right: 2×2 stat tiles */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, auto)',
          gap: '16px 34px',
        }}
      >
        {stats.map((s) => {
          const interactive = s.filter != null;
          return (
            <button
              key={s.key}
              type="button"
              onClick={interactive ? () => onFilterClick?.(s.filter as string) : undefined}
              disabled={!interactive}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 11,
                border: 'none',
                background: 'none',
                padding: 0,
                textAlign: 'left',
                cursor: interactive ? 'pointer' : 'default',
                fontFamily: 'var(--tm-font)',
              }}
            >
              <span
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: 'var(--tm-surface-2)',
                  border: '1px solid var(--tm-border-light)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: s.tone,
                  flexShrink: 0,
                }}
              >
                <Icon name={s.icon} size={18} color="currentColor" />
              </span>
              <span>
                <span
                  style={{
                    display: 'block',
                    fontSize: 22,
                    fontWeight: 700,
                    lineHeight: 1,
                    color: 'var(--tm-text)',
                  }}
                >
                  {s.value.toLocaleString()}
                </span>
                <span
                  style={{
                    display: 'block',
                    fontSize: 12,
                    color: 'var(--tm-text-3)',
                    marginTop: 3,
                  }}
                >
                  {s.label}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Collapse toggle — pushed to the top-right so it never overlaps the
          stat tiles. Hides the whole panel down to the slim bar above. */}
      <div style={{ marginLeft: 'auto', alignSelf: 'flex-start', flexShrink: 0 }}>
        <IconBtn
          name="chevronUp"
          size={16}
          color="var(--tm-text-2)"
          onClick={toggleCollapsed}
          title={t('hide')}
          aria-label={t('hide')}
        />
      </div>
    </div>
  );
}
