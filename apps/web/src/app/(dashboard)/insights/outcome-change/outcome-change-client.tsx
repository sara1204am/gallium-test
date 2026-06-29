'use client';

/**
 * OutcomeChangeClient — Insights Report 9.
 *
 * Fetches fetchOutcomeChangeByIndicator() → ChartData (bar) and renders:
 *   - A horizontal bar chart with positive deltas in green, negative in red
 *   - A DataTable with indicator labels and avgDelta values
 *
 * The ChartData.labels are indicator names; ChartData.values are avg deltas.
 */

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Chart as PrimeChart } from 'primereact/chart';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Chart as ChartJS, registerables } from 'chart.js';
import { fetchOutcomeChangeByIndicator } from '@/lib/api/analytics';
import type { ChartData } from '@ga10/shared';
import { InsightsScaffold } from '../_lib/insights-scaffold';

ChartJS.register(...registerables);

// ── Colors ─────────────────────────────────────────────────────────────────────
const COLOR_POSITIVE = '#22c55e';
const COLOR_NEGATIVE = '#ef4444';

// ── Config builder ─────────────────────────────────────────────────────────────

function buildBarConfig(data: ChartData): { type: string; data: object; options: object } {
  const backgroundColors = data.values.map((v) => (v >= 0 ? COLOR_POSITIVE : COLOR_NEGATIVE));
  return {
    type: 'bar',
    data: {
      labels: data.labels,
      datasets: [
        {
          data: data.values,
          backgroundColor: backgroundColors,
          borderRadius: 4,
          maxBarThickness: 32,
        },
      ],
    },
    options: {
      indexAxis: 'y' as const,
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
      },
      scales: {
        x: {
          grid: { color: '#f1f5f9' },
          ticks: { font: { size: 11, family: 'Inter' }, color: '#9ca3af' },
        },
        y: {
          grid: { display: false },
          ticks: { font: { size: 11, family: 'Inter' }, color: '#6b7280' },
        },
      },
    },
  };
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function EmptyState({ message }: { message: string }) {
  return (
    <div style={S.emptyState}>
      <i className="pi pi-chart-bar" style={{ fontSize: 36, color: 'var(--color-muted)', marginBottom: 8 }} />
      <p style={{ margin: 0, fontSize: 14, color: 'var(--color-muted)' }}>{message}</p>
    </div>
  );
}

// ── Component ──────────────────────────────────────────────────────────────────

interface TableRow {
  indicator: string;
  avgDelta: number;
}

export function OutcomeChangeClient() {
  const t = useTranslations('insights.outcomeChange');

  const { data, isLoading, isError } = useQuery<ChartData>({
    queryKey: ['insights', 'outcome-change-by-indicator'],
    queryFn: () => fetchOutcomeChangeByIndicator(),
    staleTime: 60_000,
  });

  const cfg = useMemo(() => (data ? buildBarConfig(data) : null), [data]);

  const tableRows = useMemo<TableRow[]>(() => {
    if (!data) return [];
    return data.labels.map((label, i) => ({
      indicator: label,
      avgDelta: data.values[i] ?? 0,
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

  // Chart height scales with number of indicators (min 200, ~30px per row)
  const chartHeight = Math.max(200, (data?.labels.length ?? 0) * 32 + 40);

  return (
    <InsightsScaffold>
      {/* Horizontal bar chart */}
      <h2 style={S.sectionTitle}>{t('chartTitle')}</h2>
      <div style={{ height: chartHeight, marginBottom: 28 }}>
        {cfg && <PrimeChart type={cfg.type} data={cfg.data} options={cfg.options} />}
      </div>

      {/* DataTable */}
      <DataTable
        value={tableRows}
        loading={isLoading}
        size="small"
        stripedRows
        sortField="avgDelta"
        sortOrder={-1}
        emptyMessage={<EmptyState message={t('empty')} />}
        style={{ fontSize: 13 }}
      >
        <Column field="indicator" header={t('col.indicator')} style={{ minWidth: 200 }} sortable />
        <Column
          field="avgDelta"
          header={t('col.avgDelta')}
          sortable
          style={{ minWidth: 120 }}
          body={(row: TableRow) => (
            <span
              style={{
                fontWeight: 600,
                color: row.avgDelta >= 0 ? COLOR_POSITIVE : COLOR_NEGATIVE,
              }}
            >
              {row.avgDelta >= 0 ? '+' : ''}
              {row.avgDelta.toFixed(2)}
            </span>
          )}
        />
      </DataTable>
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
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '48px 0',
  },
};
