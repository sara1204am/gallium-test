'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CoverageRing } from './CoverageRing';
import { type AttentionType } from './AttentionChip';
import { CoverageBar, Icon, type IconName } from '../ui';
import { listKeys, listLanguages, listVersions } from '@/lib/api/translations';

interface LangSummary {
  code: string;
  name: string;
  flag: string | null;
  isBase: boolean;
  coverage: number;
}

interface DashboardData {
  totalKeys: number;
  totalLanguages: number;
  globalCoverage: number;
  lastPublished: string | null;
  draftDays: number;
  drafts: number;
  aiGenerated: number;
  needsReview: number;
  languages: LangSummary[];
  attention: Array<{ id: string; label: string; type: AttentionType; filter: string }>;
}

export interface CompletionDashboardProps {
  onFilterClick?: (filter: string) => void;
}

/**
 * Coverage dashboard — single surface card mirroring the prototype's
 * `CompletionDashboard` (translations_editor_v2/app/root.jsx lines 4-48):
 * overall coverage ring (size 76) + per-language CoverageBars with a base
 * chip, a divider, and a 2×2 grid of stat tiles. Reads
 * `/api/translations/languages` (coverage) + `/api/translations/keys`
 * (counts: total, drafts, needs-review).
 */
export function CompletionDashboard({ onFilterClick }: CompletionDashboardProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [data, setData] = useState<DashboardData | null>(null);
  const t = useTranslations('translationManager.dashboard');

  useEffect(() => {
    let cancel = false;
    void (async () => {
      try {
        // Typed client (auto-retries the post-login `token_missing` race, P0-3).
        const [langsRes, keysRes, draftRes, reviewRes, versionsRes] = await Promise.all([
          listLanguages(),
          listKeys({ pageSize: 1 }),
          listKeys({ pageSize: 1, status: 'Draft' }),
          listKeys({ pageSize: 1, needsReview: true }),
          listVersions(),
        ]);
        if (cancel) return;
        // languages payload: [{ language: {...}, coverage, complete, draft, total }]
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
        const lastPub = (versionsRes.versions ?? []).find(
          (v: { status: string; publishedAt: string | null }) =>
            v.status === 'PUBLISHED' && v.publishedAt,
        );
        const draftDays = lastPub?.publishedAt
          ? Math.floor(
              (Date.now() - new Date(lastPub.publishedAt).getTime()) / (1000 * 60 * 60 * 24),
            )
          : 0;
        const attention: DashboardData['attention'] = [];
        for (const l of langs) {
          if (!l.isBase && l.coverage < 100) {
            attention.push({
              id: `missing_${l.code}`,
              label: t('missingPercent', { percent: 100 - l.coverage, lang: l.name }),
              type: 'warning',
              filter: `missing_${l.code}`,
            });
          }
        }
        if (draftDays > 3) {
          attention.push({
            id: 'draft_age',
            label: t('draftUnpublished', { days: draftDays }),
            type: 'info',
            filter: 'draft',
          });
        }
        setData({
          totalKeys: total,
          totalLanguages: langs.length,
          globalCoverage: coverage,
          lastPublished: lastPub?.publishedAt ?? null,
          draftDays,
          drafts: (draftRes.total ?? 0) as number,
          // INTEGRATION NOTE: the keys API exposes no AI-generated aggregate, so
          // this tile currently reuses the needs-review total. Replace with a
          // real `aiGenerated` count once the API provides one.
          aiGenerated: (reviewRes.total ?? 0) as number,
          needsReview: (reviewRes.total ?? 0) as number,
          languages: langs,
          attention,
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

  if (!data) {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{
          background: 'var(--tm-surface)',
          borderBottom: '1px solid var(--tm-border)',
          padding: '14px 20px',
          fontSize: 12,
          color: 'var(--tm-text-3)',
        }}
      >
        {t('loading')}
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
      icon: 'menu',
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
      icon: 'alertTriangle',
      tone: 'var(--tm-danger)',
      filter: 'needsReview',
    },
  ];

  return (
    <div
      style={{
        background: 'var(--tm-bg)',
        borderBottom: '1px solid var(--tm-border)',
        padding: '0 20px',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '14px 0 0',
        }}
      >
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            color: 'var(--tm-text-3)',
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
          }}
        >
          {t('translationCoverage')}
        </span>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            color: 'var(--tm-text-3)',
            fontSize: 11,
            fontFamily: 'var(--tm-font)',
          }}
        >
          {collapsed ? t('show') : t('hide')}{' '}
          <Icon name={collapsed ? 'chevronDown' : 'chevronUp'} size={12} color="currentColor" />
        </button>
      </div>

      {!collapsed && (
        <div style={{ padding: '14px 0 16px' }}>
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
                        aria-label={t('missingPercent', {
                          percent: 100 - lang.coverage,
                          lang: lang.name,
                        })}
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
          </div>
        </div>
      )}
    </div>
  );
}
