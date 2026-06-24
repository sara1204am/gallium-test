'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Chart as PrimeChart } from 'primereact/chart';
import { Chart as ChartJS, registerables } from 'chart.js';
import type { ChartData } from '@ga10/shared';
import { fetchNewIntakesTrend, fetchFormsFinalizedTrend } from '@/lib/api/analytics';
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

// ── Section heading ────────────────────────────────────────────────────────────

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 style={{ fontSize: 15, fontWeight: 600, margin: '0 0 12px', color: 'var(--color-fg)' }}>
      {children}
    </h2>
  );
}

// ── Chart config builder ──────────────────────────────────────────────────────

function buildLineCfg(cd: ChartData) {
  return {
    type: 'line' as const,
    data: {
      labels: cd.labels,
      datasets: [
        {
          data: cd.values,
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59,130,246,0.12)',
          fill: true,
          tension: 0.38,
          borderWidth: 2.5,
          pointRadius: 3,
          pointBackgroundColor: '#3b82f6',
          pointBorderColor: '#fff',
          pointBorderWidth: 1.5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false as const,
      plugins: { legend: { display: false } },
      scales: {
        x: {
          grid: { display: false },
          ticks: { font: { size: 11, family: 'Inter' }, color: '#6b7280' },
        },
        y: {
          beginAtZero: true,
          grid: { color: '#f1f5f9' },
          ticks: { font: { size: 11, family: 'Inter' }, color: '#9ca3af' },
        },
      },
    },
  };
}

// ── Main component ─────────────────────────────────────────────────────────────

export function EnrollmentFlowClient() {
  const t = useTranslations('insights.enrollmentFlow');

  const intakesQuery = useQuery<ChartData>({
    queryKey: ['insights', 'new-intakes-trend'],
    queryFn: () => fetchNewIntakesTrend(12),
    staleTime: 60_000,
  });

  const finalizedQuery = useQuery<ChartData>({
    queryKey: ['insights', 'forms-finalized-trend'],
    queryFn: () => fetchFormsFinalizedTrend(12),
    staleTime: 60_000,
  });

  const totalIntakes = useMemo(
    () => intakesQuery.data?.values.reduce((sum, v) => sum + v, 0) ?? 0,
    [intakesQuery.data],
  );

  const totalFinalized = useMemo(
    () => finalizedQuery.data?.values.reduce((sum, v) => sum + v, 0) ?? 0,
    [finalizedQuery.data],
  );

  const intakesCfg = useMemo(
    () => (intakesQuery.data ? buildLineCfg(intakesQuery.data) : null),
    [intakesQuery.data],
  );

  const finalizedCfg = useMemo(
    () => (finalizedQuery.data ? buildLineCfg(finalizedQuery.data) : null),
    [finalizedQuery.data],
  );

  const hasError = intakesQuery.isError || finalizedQuery.isError;

  if (hasError) {
    return <div style={{ color: 'var(--color-danger)' }}>{t('loadError')}</div>;
  }

  const emptyNode = (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '32px 0' }}>
      <i className="pi pi-chart-line" style={{ fontSize: 28, color: 'var(--color-muted)', marginBottom: 6 }} />
      <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>{t('empty')}</p>
    </div>
  );

  return (
    <InsightsScaffold>
      {/* KPI row */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
        <KpiTile label={t('kpi.totalIntakes')} value={totalIntakes} />
        <KpiTile label={t('kpi.totalFinalized')} value={totalFinalized} />
      </div>

      {/* Line chart: new intakes */}
      <div style={{ marginBottom: 32 }}>
        <SectionHeading>{t('intakesLabel')}</SectionHeading>
        <div style={{ height: 220 }}>
          {intakesCfg ? (
            <PrimeChart
              type={intakesCfg.type}
              data={intakesCfg.data}
              options={intakesCfg.options}
              style={{ height: '100%' }}
            />
          ) : intakesQuery.isLoading ? null : emptyNode}
        </div>
      </div>

      {/* Line chart: forms finalized */}
      <div>
        <SectionHeading>{t('finalizedLabel')}</SectionHeading>
        <div style={{ height: 220 }}>
          {finalizedCfg ? (
            <PrimeChart
              type={finalizedCfg.type}
              data={finalizedCfg.data}
              options={finalizedCfg.options}
              style={{ height: '100%' }}
            />
          ) : finalizedQuery.isLoading ? null : emptyNode}
        </div>
      </div>
    </InsightsScaffold>
  );
}
