'use client';

import { useTranslations } from 'next-intl';
import { Btn, Icon, type IconName } from '../ui';
import type { AIReportRow } from '@/lib/api/translations';

export interface AIReportCardProps {
  spec: {
    checkType: string;
    title: string;
    description: string;
    icon: IconName;
  };
  report: AIReportRow | null;
  running: boolean;
  onRun: () => void;
  onView: () => void;
}

function totalIssuesFromSummary(summary: unknown): number | null {
  if (!summary || typeof summary !== 'object') return null;
  const v = (summary as Record<string, unknown>).totalIssues;
  return typeof v === 'number' ? v : null;
}

function predominantToneFromSummary(summary: unknown): string | null {
  if (!summary || typeof summary !== 'object') return null;
  const v = (summary as Record<string, unknown>).predominantTone;
  return typeof v === 'string' ? v : null;
}

export function AIReportCard({ spec, report, running, onRun, onView }: AIReportCardProps) {
  const t = useTranslations('translationManager.aiReports');
  const total = report ? totalIssuesFromSummary(report.summary) : null;
  const tone = report ? predominantToneFromSummary(report.summary) : null;
  const stale = report ? Date.now() - new Date(report.ranAt).getTime() > 24 * 60 * 60 * 1000 : false;
  return (
    <article
      style={{
        background: '#fff',
        border: '1px solid var(--tm-border)',
        borderRadius: 10,
        padding: 14,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <header style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div
          style={{
            width: 32,
            height: 32,
            borderRadius: 7,
            background: 'var(--tm-ai-light)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={spec.icon} size={15} color="var(--tm-ai)" />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--tm-text)' }}>{spec.title}</div>
          <div style={{ fontSize: 11, color: 'var(--tm-text-3)', marginTop: 1 }}>
            {report ? (
              <>
                {t('lastRun', { at: new Date(report.ranAt).toLocaleString() })}
                {stale && (
                  <span style={{ color: 'var(--tm-warning)', marginLeft: 6 }}>· {t('stale')}</span>
                )}
              </>
            ) : (
              t('neverRun')
            )}
          </div>
        </div>
      </header>
      <div style={{ fontSize: 12, color: 'var(--tm-text-2)', minHeight: 32 }}>{spec.description}</div>
      {report && (
        <div
          style={{
            display: 'flex',
            gap: 8,
            padding: 8,
            background: 'var(--tm-bg)',
            borderRadius: 7,
            border: '1px solid var(--tm-border-light)',
          }}
        >
          {total !== null && (
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 10, color: 'var(--tm-text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {t('issues')}
              </div>
              <div
                style={{
                  fontSize: 18,
                  fontWeight: 700,
                  color: total > 0 ? 'var(--tm-warning)' : 'var(--tm-success)',
                }}
              >
                {total}
              </div>
            </div>
          )}
          {tone && (
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 10, color: 'var(--tm-text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {t('tone')}
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--tm-text)', textTransform: 'capitalize' }}>
                {tone}
              </div>
            </div>
          )}
        </div>
      )}
      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
        <Btn variant="ghost" icon="eye" size="sm" onClick={onView} disabled={!report}>
          {t('viewDetails')}
        </Btn>
        <Btn variant="outline" icon="refresh" size="sm" onClick={onRun} loading={running}>
          {t('rerun')}
        </Btn>
      </div>
    </article>
  );
}
