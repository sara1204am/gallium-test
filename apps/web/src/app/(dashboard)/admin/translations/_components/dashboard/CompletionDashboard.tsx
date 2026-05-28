'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CoverageRing } from './CoverageRing';
import { AttentionChip, type AttentionType } from './AttentionChip';
import { CoverageBar, getCoverageColor, Icon } from '../ui';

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
  languages: LangSummary[];
  attention: Array<{ id: string; label: string; type: AttentionType; filter: string }>;
}

export interface CompletionDashboardProps {
  onFilterClick?: (filter: string) => void;
}

/**
 * Coverage dashboard — collapsible strip mirroring the prototype's Dashboard
 * component. Reads `/api/translations/languages` (coverage) +
 * `/api/translations/keys?orphaned=true` for the action-needed chips.
 */
export function CompletionDashboard({ onFilterClick }: CompletionDashboardProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [data, setData] = useState<DashboardData | null>(null);
  const t = useTranslations('translationManager.dashboard');

  useEffect(() => {
    let cancel = false;
    void (async () => {
      try {
        const [langsRes, keysRes, versionsRes] = await Promise.all([
          fetch('/api/translations/languages', { credentials: 'include' }).then((r) => r.json()),
          fetch('/api/translations/keys?pageSize=1', { credentials: 'include' }).then((r) => r.json()),
          fetch('/api/translations/versions', { credentials: 'include' }).then((r) => r.json()),
        ]);
        if (cancel) return;
        // languages payload: [{ language: {...}, coverage, complete, draft, total }]
        const rawLangs = (langsRes.languages ?? []) as Array<{
          language: { code: string; name: string; flag: string | null; isBase: boolean };
          coverage: number;
        }>;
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
          (v: { status: string; publishedAt: string | null }) => v.status === 'PUBLISHED' && v.publishedAt,
        );
        const draftDays = lastPub?.publishedAt
          ? Math.floor((Date.now() - new Date(lastPub.publishedAt).getTime()) / (1000 * 60 * 60 * 24))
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
          background: '#fff',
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

  return (
    <div style={{ background: '#fff', borderBottom: '1px solid var(--tm-border)', padding: '0 20px' }}>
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
        <div style={{ paddingBottom: 16 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'auto 1fr auto',
              gap: 24,
              alignItems: 'start',
              marginTop: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <CoverageRing pct={data.globalCoverage} />
              <div>
                <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--tm-text)', lineHeight: 1 }}>
                  {data.totalKeys.toLocaleString()}
                </div>
                <div style={{ fontSize: 12, color: 'var(--tm-text-3)', marginTop: 2 }}>{t('totalKeysLabel')}</div>
                <div style={{ fontSize: 12, color: 'var(--tm-text-3)', marginTop: 6 }}>
                  {t('languagesActive', { count: data.totalLanguages })}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 4 }}>
              {data.languages.map((lang) => (
                <div
                  key={lang.code}
                  style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', alignItems: 'center', gap: 10 }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {lang.flag && <span style={{ fontSize: 14 }}>{lang.flag}</span>}
                    <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--tm-text-2)' }}>{lang.name}</span>
                    {lang.isBase && (
                      <span
                        style={{
                          fontSize: 9,
                          fontWeight: 700,
                          letterSpacing: '0.04em',
                          color: 'var(--tm-accent)',
                          background: 'var(--tm-accent-light)',
                          padding: '1px 4px',
                          borderRadius: 3,
                        }}
                      >
                        {t('baseBadge')}
                      </span>
                    )}
                  </div>
                  <CoverageBar pct={lang.coverage} showLabel={false} height={7} />
                  <button
                    type="button"
                    onClick={() => !lang.isBase && onFilterClick?.(`missing_${lang.code}`)}
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: getCoverageColor(lang.coverage),
                      background: 'none',
                      border: 'none',
                      cursor: lang.isBase ? 'default' : 'pointer',
                      fontFamily: 'var(--tm-font)',
                      minWidth: 36,
                      textAlign: 'right',
                    }}
                  >
                    {lang.coverage}%
                  </button>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 240 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: 'var(--tm-text-3)',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  marginBottom: 4,
                }}
              >
                {t('actionNeeded')}
              </div>
              {data.attention.length === 0 && (
                <span style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>{t('allClear')}</span>
              )}
              {data.attention.map((a) => (
                <AttentionChip key={a.id} label={a.label} type={a.type} onClick={() => onFilterClick?.(a.filter)} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
