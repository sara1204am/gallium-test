'use client';

/**
 * RiskByOfficeClient — Insights Report 10.
 *
 * Fetches fetchRiskByOffice() → RiskByOfficeDto[] and renders:
 *   - A stacked bar chart (X = officeName, one dataset per risk level)
 *   - A totals DataTable with columns: office, none, low, medium, high, critical, total
 *
 * Risk level colors:
 *   none     = #94a3b8
 *   low      = #22c55e
 *   medium   = #f59e0b
 *   high     = #f97316
 *   critical = #ef4444
 */

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Chart as PrimeChart } from 'primereact/chart';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Chart as ChartJS, registerables } from 'chart.js';
import { fetchRiskByOffice } from '@/lib/api/analytics';
import type { RiskByOfficeDto } from '@/lib/api/analytics';
import { InsightsScaffold } from '../_lib/insights-scaffold';

ChartJS.register(...registerables);

// ── Risk level config ──────────────────────────────────────────────────────────

const RISK_LEVELS = ['none', 'low', 'medium', 'high', 'critical'] as const;
type RiskLevel = (typeof RISK_LEVELS)[number];

const RISK_COLORS: Record<RiskLevel, string> = {
  none: '#94a3b8',
  low: '#22c55e',
  medium: '#f59e0b',
  high: '#f97316',
  critical: '#ef4444',
};

// ── Config builder ─────────────────────────────────────────────────────────────

function buildStackedBarConfig(
  rows: RiskByOfficeDto[],
  levelLabels: Record<RiskLevel, string>,
): { type: string; data: object; options: object } {
  const officeNames = rows.map((r) => r.officeName);
  const datasets = RISK_LEVELS.map((level) => ({
    label: levelLabels[level],
    data: rows.map((r) => r.byLevel[level] ?? 0),
    backgroundColor: RISK_COLORS[level],
    borderRadius: 3,
    maxBarThickness: 52,
  }));
  return {
    type: 'bar',
    data: { labels: officeNames, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: {
          display: true,
          position: 'bottom' as const,
          labels: { boxWidth: 12, boxHeight: 12, padding: 14, font: { size: 11, family: 'Inter' }, color: '#6b7280' },
        },
      },
      scales: {
        x: {
          stacked: true,
          grid: { display: false },
          ticks: { font: { size: 11, family: 'Inter' }, color: '#6b7280' },
        },
        y: {
          stacked: true,
          beginAtZero: true,
          grid: { color: '#f1f5f9' },
          ticks: { font: { size: 11, family: 'Inter' }, color: '#9ca3af' },
        },
      },
    },
  };
}

// ── Table row type ─────────────────────────────────────────────────────────────

interface TotalsRow {
  officeName: string;
  none: number;
  low: number;
  medium: number;
  high: number;
  critical: number;
  total: number;
}

function buildTotalsRows(rows: RiskByOfficeDto[]): TotalsRow[] {
  return rows.map((r) => {
    const none = r.byLevel['none'] ?? 0;
    const low = r.byLevel['low'] ?? 0;
    const medium = r.byLevel['medium'] ?? 0;
    const high = r.byLevel['high'] ?? 0;
    const critical = r.byLevel['critical'] ?? 0;
    return {
      officeName: r.officeName,
      none,
      low,
      medium,
      high,
      critical,
      total: none + low + medium + high + critical,
    };
  });
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function EmptyState({ message }: { message: string }) {
  return (
    <div style={S.emptyState}>
      <i className="pi pi-building" style={{ fontSize: 36, color: 'var(--color-muted)', marginBottom: 8 }} />
      <p style={{ margin: 0, fontSize: 14, color: 'var(--color-muted)' }}>{message}</p>
    </div>
  );
}

// ── Component ──────────────────────────────────────────────────────────────────

export function RiskByOfficeClient() {
  const t = useTranslations('insights.riskByOffice');

  const { data, isLoading, isError } = useQuery<RiskByOfficeDto[]>({
    queryKey: ['insights', 'risk-by-office'],
    queryFn: () => fetchRiskByOffice(),
    staleTime: 60_000,
  });

  const levelLabels: Record<RiskLevel, string> = {
    none: t('col.none'),
    low: t('col.low'),
    medium: t('col.medium'),
    high: t('col.high'),
    critical: t('col.critical'),
  };

  const cfg = useMemo(
    () => (data && data.length > 0 ? buildStackedBarConfig(data, levelLabels) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data],
  );

  const totalsRows = useMemo(() => (data ? buildTotalsRows(data) : []), [data]);
  const hasData = totalsRows.length > 0;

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
      {/* Stacked bar chart */}
      <h2 style={S.sectionTitle}>{t('chartTitle')}</h2>
      <div style={S.chartWrap}>
        {cfg && <PrimeChart type={cfg.type} data={cfg.data} options={cfg.options} />}
      </div>

      {/* Totals table */}
      <div style={{ marginTop: 28 }}>
        <DataTable
          value={totalsRows}
          loading={isLoading}
          size="small"
          stripedRows
          emptyMessage={<EmptyState message={t('empty')} />}
          style={{ fontSize: 13 }}
        >
          <Column field="officeName" header={t('col.office')} style={{ minWidth: 160 }} sortable />
          <Column field="none" header={t('col.none')} style={{ minWidth: 70 }} sortable />
          <Column field="low" header={t('col.low')} style={{ minWidth: 70 }} sortable />
          <Column field="medium" header={t('col.medium')} style={{ minWidth: 80 }} sortable />
          <Column field="high" header={t('col.high')} style={{ minWidth: 70 }} sortable />
          <Column field="critical" header={t('col.critical')} style={{ minWidth: 80 }} sortable />
          <Column field="total" header={t('col.total')} style={{ minWidth: 70, fontWeight: 600 }} sortable />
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
    height: 300,
    marginBottom: 8,
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '48px 0',
  },
};
