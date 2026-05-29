'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AIReportCard } from './AIReportCard';
import { AIReportDetailsSidebar } from './AIReportDetailsSidebar';
import { Btn } from '../ui';
import { EmptyState } from '../empty-states/EmptyState';
import {
  AIConfigurationError,
  listAIReports,
  runAIReport,
  type AIReportRow,
} from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';

export interface AIReportsClientProps {
  targetLangs: Array<{ code: string; name: string }>;
}

interface CardSpec {
  checkType: string;
  title: string;
  description: string;
  icon: 'sparkles' | 'check' | 'book' | 'info' | 'layers';
}

export function AIReportsClient({ targetLangs }: AIReportsClientProps) {
  const t = useTranslations('translationManager.aiReports');
  const toastRef = useTranslationsToast();
  const [reports, setReports] = useState<AIReportRow[] | null>(null);
  const [openDetailsId, setOpenDetailsId] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await listAIReports();
      setReports(res.reports);
    } catch {
      // ignore — empty state.
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const cardSpecs: CardSpec[] = useMemo(() => {
    const base: CardSpec[] = [
      {
        checkType: 'placeholders',
        title: t('check.placeholders.title'),
        description: t('check.placeholders.description'),
        icon: 'check',
      },
      {
        checkType: 'lengths',
        title: t('check.lengths.title'),
        description: t('check.lengths.description'),
        icon: 'check',
      },
      {
        checkType: 'glossary',
        title: t('check.glossary.title'),
        description: t('check.glossary.description'),
        icon: 'book',
      },
    ];
    for (const l of targetLangs) {
      base.push({
        checkType: `tone:${l.code}`,
        title: t('check.tone.title', { name: l.name }),
        description: t('check.tone.description', { name: l.name }),
        icon: 'info',
      });
    }
    return base;
  }, [targetLangs, t]);

  const byCheckType = new Map<string, AIReportRow>();
  for (const r of reports ?? []) byCheckType.set(r.checkType, r);

  const onRun = async (checkType: string) => {
    setRunningId(checkType);
    try {
      const res = await runAIReport(checkType);
      if (res.kind === 'sync') {
        toastRef.current?.show({
          severity: 'success',
          summary: t('toast.checkFinished'),
          life: 2500,
        });
        await refresh();
      } else {
        toastRef.current?.show({
          severity: 'info',
          summary: t('toast.checkEnqueued'),
          detail: t('toast.checkEnqueuedDetail'),
          life: 2500,
        });
      }
    } catch (e) {
      if (e instanceof AIConfigurationError) {
        toastRef.current?.show({
          severity: 'warn',
          summary: t('toast.aiNotConfigured'),
          detail: t('toast.aiNotConfiguredDetail'),
          life: 4000,
        });
      } else {
        toastRef.current?.show({
          severity: 'error',
          summary: t('toast.runFailed'),
          detail: e instanceof Error ? e.message : t('toast.unknown'),
          life: 4000,
        });
      }
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div style={{ flex: 1, background: 'var(--tm-bg)', padding: '20px 24px', overflowY: 'auto' }}>
      <div style={{ maxWidth: 1200, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <header className="tm-page-header" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h1
              style={{
                fontFamily: 'var(--tm-font)',
                fontSize: 22,
                fontWeight: 700,
                color: 'var(--tm-text)',
                margin: 0,
              }}
            >
              {t('title')}
            </h1>
            <p style={{ fontFamily: 'var(--tm-font)', fontSize: 13, color: 'var(--tm-text-3)', margin: '4px 0 0' }}>
              {t('subtitle')}
            </p>
          </div>
          <Btn variant="outline" icon="sparkles" onClick={() => void onRun('all')} loading={runningId === 'all'}>
            {t('runAll')}
          </Btn>
        </header>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
            gap: 14,
          }}
        >
          {cardSpecs.map((s) => {
            const report = byCheckType.get(s.checkType);
            return (
              <AIReportCard
                key={s.checkType}
                spec={s}
                report={report ?? null}
                running={runningId === s.checkType}
                onRun={() => void onRun(s.checkType)}
                onView={() => report && setOpenDetailsId(report.id)}
              />
            );
          })}
        </div>
        {reports !== null && reports.length === 0 && (
          <EmptyState icon="info" title={t('empty.title')} message={t('empty.message')} />
        )}
      </div>

      <AIReportDetailsSidebar
        reportId={openDetailsId}
        onClose={() => setOpenDetailsId(null)}
      />
    </div>
  );
}
