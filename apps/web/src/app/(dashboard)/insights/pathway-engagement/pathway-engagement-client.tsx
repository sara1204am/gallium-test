'use client';

/**
 * PathwayEngagementClient — Insights Report 11.
 *
 * Fetches fetchEngagementsByPathway() → ChartData (bar) and renders:
 *   - A vertical bar chart (pathway name on X, engagement count on Y)
 *   - A DataTable with pathway / engagements columns
 */

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Chart as PrimeChart } from 'primereact/chart';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Chart as ChartJS, registerables } from 'chart.js';
import { fetchEngagementsByPathway } from '@/lib/api/analytics';
import type { ChartData } from '@ga10/shared';
import { InsightsScaffold } from '../_lib/insights-scaffold';

ChartJS.register(...registerables);

// ── Config builder ─────────────────────────────────────────────────────────────

const ACCENT = '#8b5cf6';

function buildBarConfig(data: ChartData): { type: string; data: object; options: object } {
  return {
    type: 'bar',
    data: {
      labels: data.labels,
      datasets: [
        {
          data: data.values,
          backgroundColor: ACCENT,
          borderRadius: 6,
          maxBarThickness: 48,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { font: { size: 11, family: 'Inter' }, color: '#6b7280' },
        },
        y: {
          beginAtZero: true,
          grid: { color: '#f1f5f9' },
          ticks: { font: { size: 11, family: 'Inter' }, color: '#9ca3af', precision: 0 },
        },
      },
    },
  };
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function EmptyState({ message }: { message: string }) {
  return (
    <div style={S.emptyState}>
      <i className="pi pi-sitemap" style={{ fontSize: 36, color: 'var(--color-muted)', marginBottom: 8 }} />
      <p style={{ margin: 0, fontSize: 14, color: 'var(--color-muted)' }}>{message}</p>
    </div>
  );
}

// ── Table row ─────────────────────────────────────────────────────────────────

interface TableRow {
  pathway: string;
  engagements: number;
}

// ── Component ──────────────────────────────────────────────────────────────────

export function PathwayEngagementClient() {
  const t = useTranslations('insights.pathwayEngagement');

  const { data, isLoading, isError } = useQuery<ChartData>({
    queryKey: ['insights', 'engagements-by-pathway'],
    queryFn: () => fetchEngagementsByPathway(),
    staleTime: 60_000,
  });

  const cfg = useMemo(() => (data ? buildBarConfig(data) : null), [data]);

  const tableRows = useMemo<TableRow[]>(() => {
    if (!data) return [];
    return data.labels.map((label, i) => ({
      pathway: label,
      engagements: data.values[i] ?? 0,
    }));
  }, [data]);

  const hasData = tableRows.length > 0;

  if (isError) {
    return (
      <div style={{ color: 'var(--color-danger, #dc2626)', fontSize: 13, padding: 12 }}>
        {t('loadError')}
      </div>
    );
  }

  if (!isLoading && !hasData) {
    return <EmptyState message={t('empty')} />;
  }

  return (
    <InsightsScaffold>
      {/* Bar chart */}
      <h2 style={S.sectionTitle}>{t('chartTitle')}</h2>
      <div style={S.chartWrap}>
        {cfg && <PrimeChart type={cfg.type} data={cfg.data} options={cfg.options} />}
      </div>

      {/* DataTable */}
      <div style={{ marginTop: 24 }}>
        <DataTable
          value={tableRows}
          loading={isLoading}
          size="small"
          stripedRows
          sortField="engagements"
          sortOrder={-1}
          emptyMessage={<EmptyState message={t('empty')} />}
          style={{ fontSize: 13 }}
        >
          <Column field="pathway" header={t('col.pathway')} style={{ minWidth: 200 }} sortable />
          <Column field="engagements" header={t('col.engagements')} style={{ minWidth: 120 }} sortable />
        </DataTable>
      </div>
    </InsightsScaffold>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  sectionTitle: {
    margin: '0 0 12px',
    fontSize: 15,
    fontWeight: 600,
    color: 'var(--color-fg)',
  },
  chartWrap: {
    height: 260,
    marginBottom: 8,
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '48px 0',
  },
};
