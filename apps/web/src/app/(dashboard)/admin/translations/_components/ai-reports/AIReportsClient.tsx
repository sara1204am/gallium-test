'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AIReportCard } from './AIReportCard';
import { AIReportDetailsSidebar } from './AIReportDetailsSidebar';
import { Btn, Icon } from '../ui';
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
        title: 'Placeholders',
        description: 'Detects {name}, {count} mismatches between source and target translations.',
        icon: 'check',
      },
      {
        checkType: 'lengths',
        title: 'Lengths',
        description: 'Flags translations that overflow their inferred UI element (button, label, body).',
        icon: 'check',
      },
      {
        checkType: 'glossary',
        title: 'Glossary',
        description: 'Checks every translation against mandatory glossary terminology.',
        icon: 'book',
      },
    ];
    for (const l of targetLangs) {
      base.push({
        checkType: `tone:${l.code}`,
        title: `Tone · ${l.name}`,
        description: `Detects the dominant tone of ${l.name} translations and flags outliers.`,
        icon: 'info',
      });
    }
    return base;
  }, [targetLangs]);

  const byCheckType = new Map<string, AIReportRow>();
  for (const r of reports ?? []) byCheckType.set(r.checkType, r);

  const onRun = async (checkType: string) => {
    setRunningId(checkType);
    try {
      const res = await runAIReport(checkType);
      if (res.kind === 'sync') {
        toastRef.current?.show({
          severity: 'success',
          summary: 'Check finished',
          life: 2500,
        });
        await refresh();
      } else {
        toastRef.current?.show({
          severity: 'info',
          summary: 'Check enqueued',
          detail: 'Refresh the page when the worker notifies you.',
          life: 2500,
        });
      }
    } catch (e) {
      if (e instanceof AIConfigurationError) {
        toastRef.current?.show({
          severity: 'warn',
          summary: 'AI not configured',
          detail: 'Set ANTHROPIC_API_KEY to use AI features.',
          life: 4000,
        });
      } else {
        toastRef.current?.show({
          severity: 'error',
          summary: 'Run failed',
          detail: e instanceof Error ? e.message : 'Unknown',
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
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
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
              AI Reports
            </h1>
            <p style={{ fontFamily: 'var(--tm-font)', fontSize: 13, color: 'var(--tm-text-3)', margin: '4px 0 0' }}>
              Latest results from every AI check across the corpus. Open a card to inspect the full output.
            </p>
          </div>
          <Btn variant="outline" icon="sparkles" onClick={() => void onRun('all')} loading={runningId === 'all'}>
            Run all checks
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
          <section
            style={{
              background: '#fff',
              border: '1px dashed var(--tm-border)',
              borderRadius: 10,
              padding: '36px 24px',
              textAlign: 'center',
              marginTop: 8,
            }}
          >
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 8,
                background: 'var(--tm-info-light)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 12,
              }}
            >
              <Icon name="info" size={20} color="var(--tm-info)" />
            </div>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--tm-text)' }}>
              No AI reports yet
            </div>
            <div style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>
              Run any check above to populate this page.
            </div>
          </section>
        )}
      </div>

      <AIReportDetailsSidebar
        reportId={openDetailsId}
        onClose={() => setOpenDetailsId(null)}
      />
    </div>
  );
}
