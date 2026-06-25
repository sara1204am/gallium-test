'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Chart as PrimeChart } from 'primereact/chart';
import { Chart as ChartJS, registerables } from 'chart.js';
import type { ChartData } from '@ga10/shared';
import { fetchEnrollmentsByService, fetchCasesPerOffice } from '@/lib/api/analytics';
import { InsightsScaffold } from '../_lib/insights-scaffold';

ChartJS.register(...registerables);

// ── Sub-components ─────────────────────────────────────────────────────────────

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 style={{ fontSize: 15, fontWeight: 600, margin: '0 0 12px', color: 'var(--color-fg)' }}>
      {children}
    </h2>
  );
}

// ── Chart config builders ──────────────────────────────────────────────────────

function buildBarCfg(cd: ChartData) {
  return {
    type: 'bar' as const,
    data: {
      labels: cd.labels,
      datasets: [
        {
          data: cd.values,
          backgroundColor: '#3b82f6',
          borderRadius: 6,
          maxBarThickness: 46,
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

// ── Panel component ────────────────────────────────────────────────────────────

interface PanelProps {
  heading: string;
  data: ChartData | undefined;
  isLoading: boolean;
  isError: boolean;
  loadError: string;
  empty: string;
  colLabel: string;
  colCount: string;
}

function ChartPanel({ heading, data, isLoading, isError, loadError, empty, colLabel, colCount }: PanelProps) {
  const barCfg = useMemo(() => (data ? buildBarCfg(data) : null), [data]);

  const tableRows = useMemo(
    () => data?.labels?.map((label, i) => ({ label, value: data.values[i] ?? 0 })) ?? [],
    [data],
  );

  if (isError) {
    return <div style={{ color: 'var(--color-danger)', fontSize: 13 }}>{loadError}</div>;
  }

  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <SectionHeading>{heading}</SectionHeading>

      {/* Bar chart */}
      <div style={{ height: 240, marginBottom: 16 }}>
        {barCfg ? (
          <PrimeChart type={barCfg.type} data={barCfg.data} options={barCfg.options} style={{ height: '100%' }} />
        ) : isLoading ? null : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '32px 0' }}>
            <i className="pi pi-chart-bar" style={{ fontSize: 28, color: 'var(--color-muted)', marginBottom: 6 }} />
            <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>{empty}</p>
          </div>
        )}
      </div>

      {/* Summary table */}
      <DataTable
        value={tableRows}
        loading={isLoading}
        size="small"
        stripedRows
        emptyMessage={
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '24px 0' }}>
            <i className="pi pi-chart-bar" style={{ fontSize: 24, color: 'var(--color-muted)', marginBottom: 6 }} />
            <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>{empty}</p>
          </div>
        }
        style={{ fontSize: 13 }}
      >
        <Column field="label" header={colLabel} style={{ minWidth: 140 }} />
        <Column field="value" header={colCount} style={{ minWidth: 80 }} />
      </DataTable>
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export function ActiveByServiceOfficeClient() {
  const t = useTranslations('insights.activeByServiceOffice');

  const serviceQuery = useQuery<ChartData>({
    queryKey: ['insights', 'enrollments-by-service'],
    queryFn: () => fetchEnrollmentsByService(),
    staleTime: 60_000,
  });

  const officeQuery = useQuery<ChartData>({
    queryKey: ['insights', 'cases-per-office'],
    queryFn: () => fetchCasesPerOffice(),
    staleTime: 60_000,
  });

  return (
    <InsightsScaffold>
      <div style={{ display: 'flex', gap: 24 }}>
        <ChartPanel
          heading={t('serviceTitle')}
          data={serviceQuery.data}
          isLoading={serviceQuery.isLoading}
          isError={serviceQuery.isError}
          loadError={t('loadError')}
          empty={t('empty')}
          colLabel={t('col.label')}
          colCount={t('col.count')}
        />
        <ChartPanel
          heading={t('officeTitle')}
          data={officeQuery.data}
          isLoading={officeQuery.isLoading}
          isError={officeQuery.isError}
          loadError={t('loadError')}
          empty={t('empty')}
          colLabel={t('col.label')}
          colCount={t('col.count')}
        />
      </div>
    </InsightsScaffold>
  );
}
