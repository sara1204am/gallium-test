'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Chart as PrimeChart } from 'primereact/chart';
import { Chart as ChartJS, registerables } from 'chart.js';
import type { ChartData } from '@ga10/shared';
import type { CaseKpisDto } from '@/lib/api/analytics';
import { fetchFormStatusBreakdown, fetchCaseKpis } from '@/lib/api/analytics';
import { localizeChart } from '../_lib/localize-labels';
import { InsightsScaffold } from '../_lib/insights-scaffold';

ChartJS.register(...registerables);

// ── KPI tile ──────────────────────────────────────────────────────────────────

function KpiTile({ label, value }: { label: string; value: string | number }) {
  return (
    <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '16px 20px', minWidth: 140 }}>
      <div style={{ fontSize: 11, color: 'var(--color-muted)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--color-fg)' }}>{value}</div>
    </div>
  );
}

// ── Chart config builder ──────────────────────────────────────────────────────

function buildDoughnutCfg(cd: ChartData) {
  return {
    type: 'doughnut' as const,
    data: {
      labels: cd.labels,
      datasets: [
        {
          data: cd.values,
          backgroundColor: ['#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'],
          borderWidth: 2,
          borderColor: '#fff',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false as const,
      cutout: '62%',
      plugins: {
        legend: {
          display: true,
          position: 'bottom' as const,
          labels: {
            boxWidth: 10,
            boxHeight: 10,
            padding: 12,
            font: { size: 11, family: 'Inter' },
            color: '#6b7280',
          },
        },
      },
    },
  };
}

// ── Main component ─────────────────────────────────────────────────────────────

export function FormsCompletionClient() {
  const t = useTranslations('insights.formsCompletion');
  const tEnums = useTranslations('insights.enums');

  const breakdownQuery = useQuery<ChartData>({
    queryKey: ['insights', 'form-status-breakdown'],
    queryFn: () => fetchFormStatusBreakdown(),
    staleTime: 60_000,
  });

  const kpisQuery = useQuery<CaseKpisDto>({
    queryKey: ['insights', 'case-kpis'],
    queryFn: () => fetchCaseKpis(),
    staleTime: 60_000,
  });

  // Translate fixed-enum form status labels returned by the server in English.
  const localizedBreakdown = useMemo(
    () =>
      breakdownQuery.data
        ? localizeChart(breakdownQuery.data, 'formStatus', tEnums)
        : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [breakdownQuery.data],
  );

  const doughnutCfg = useMemo(
    () => (localizedBreakdown ? buildDoughnutCfg(localizedBreakdown) : null),
    [localizedBreakdown],
  );

  const tableRows = useMemo(
    () =>
      localizedBreakdown?.labels?.map((label, i) => ({
        label,
        value: localizedBreakdown.values[i] ?? 0,
      })) ?? [],
    [localizedBreakdown],
  );

  const kpiValues = useMemo(() => {
    const kpis = kpisQuery.data;
    if (!kpis) return { pending: '—', finalizedThisWeek: '—', avgDays: '—', completionRate: '—' };

    const pending = kpis.formsPendingValidation;
    const finalized = kpis.formsFinalizedThisWeek;
    const avg = kpis.avgDaysToFinalize;
    const total = pending + finalized;
    const rate = total > 0 ? ((finalized / total) * 100).toFixed(1) + '%' : '—';

    return {
      pending: String(pending),
      finalizedThisWeek: String(finalized),
      avgDays: avg !== null ? avg.toFixed(1) + ' days' : '—',
      completionRate: rate,
    };
  }, [kpisQuery.data]);

  if (breakdownQuery.isError || kpisQuery.isError) {
    return <div style={{ color: 'var(--color-danger)' }}>{t('loadError')}</div>;
  }

  return (
    <InsightsScaffold>
      {/* KPI row */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
        <KpiTile label={t('kpi.pending')} value={kpiValues.pending} />
        <KpiTile label={t('kpi.finalizedThisWeek')} value={kpiValues.finalizedThisWeek} />
        <KpiTile label={t('kpi.avgDays')} value={kpiValues.avgDays} />
        <KpiTile label={t('kpi.completionRate')} value={kpiValues.completionRate} />
      </div>

      {/* Doughnut chart */}
      <div style={{ display: 'flex', gap: 32, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ width: 300, height: 300, flexShrink: 0 }}>
          {doughnutCfg ? (
            <PrimeChart
              type={doughnutCfg.type}
              data={doughnutCfg.data}
              options={doughnutCfg.options}
              style={{ height: '100%' }}
            />
          ) : breakdownQuery.isLoading ? null : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '32px 0' }}>
              <i className="pi pi-file-check" style={{ fontSize: 28, color: 'var(--color-muted)', marginBottom: 6 }} />
              <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>{t('empty')}</p>
            </div>
          )}
        </div>

        {/* Summary table */}
        <div style={{ flex: 1, minWidth: 200 }}>
          <DataTable
            value={tableRows}
            loading={breakdownQuery.isLoading}
            size="small"
            stripedRows
            emptyMessage={
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '24px 0' }}>
                <i className="pi pi-file-check" style={{ fontSize: 24, color: 'var(--color-muted)', marginBottom: 6 }} />
                <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>{t('empty')}</p>
              </div>
            }
            style={{ fontSize: 13 }}
          >
            <Column field="label" header={t('col.status')} style={{ minWidth: 140 }} />
            <Column field="value" header={t('col.count')} style={{ minWidth: 80 }} />
          </DataTable>
        </div>
      </div>
    </InsightsScaffold>
  );
}
