'use client';

/**
 * OutcomeTrendClient — Insights Report 8.
 *
 * Loads all indicators via listIndicators(), lets the user pick one via
 * a Dropdown, then fetches fetchOutcomeProgression(indicatorId) and renders:
 *   - A PrimeReact Chart (line) — quarters on X, average value on Y
 *   - A DataTable with the same quarter/value pairs
 *
 * Empty state shown when no indicator is selected or data is empty.
 */

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Dropdown } from 'primereact/dropdown';
import { Chart as PrimeChart } from 'primereact/chart';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Chart as ChartJS, registerables } from 'chart.js';
import { listIndicators, type IndicatorRow } from '@/lib/api/outcome';
import { fetchOutcomeProgression } from '@/lib/api/analytics';
import type { ChartData } from '@ga10/shared';
import { InsightsScaffold } from '../_lib/insights-scaffold';

ChartJS.register(...registerables);

// ── Helpers ────────────────────────────────────────────────────────────────────

const ACCENT = '#3b82f6';

function buildLineConfig(data: ChartData): { type: string; data: object; options: object } {
  const rgb = '59,130,246';
  return {
    type: 'line',
    data: {
      labels: data.labels,
      datasets: [
        {
          data: data.values,
          borderColor: ACCENT,
          backgroundColor: `rgba(${rgb},0.12)`,
          fill: true,
          tension: 0.38,
          borderWidth: 2.5,
          pointRadius: 4,
          pointBackgroundColor: ACCENT,
          pointBorderColor: '#fff',
          pointBorderWidth: 1.5,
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
        x: { grid: { display: false }, ticks: { font: { size: 11, family: 'Inter' }, color: '#6b7280' } },
        y: {
          beginAtZero: false,
          grid: { color: '#f1f5f9' },
          ticks: { font: { size: 11, family: 'Inter' }, color: '#9ca3af' },
        },
      },
    },
  };
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function EmptyState({ message }: { message: string }) {
  return (
    <div style={S.emptyState}>
      <i className="pi pi-chart-line" style={{ fontSize: 36, color: 'var(--color-muted)', marginBottom: 8 }} />
      <p style={{ margin: 0, fontSize: 14, color: 'var(--color-muted)' }}>{message}</p>
    </div>
  );
}

// ── Component ──────────────────────────────────────────────────────────────────

export function OutcomeTrendClient() {
  const t = useTranslations('insights.outcomeTrend');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Load all indicators for the dropdown
  const indicators = useQuery<{ rows: IndicatorRow[]; nextCursor?: string; total: number }>({
    queryKey: ['indicators', 'list-all'],
    queryFn: () => listIndicators({ limit: 200 }),
    staleTime: 120_000,
  });

  const dropdownOptions = useMemo<Array<{ label: string; value: string }>>(() => {
    return (indicators.data?.rows ?? []).map((ind) => ({
      label: ind.name,
      value: ind.id,
    }));
  }, [indicators.data]);

  // Fetch progression only when an indicator is selected
  const progression = useQuery<ChartData>({
    queryKey: ['insights', 'outcome-progression', selectedId],
    queryFn: () => fetchOutcomeProgression(selectedId!),
    enabled: selectedId !== null,
    staleTime: 60_000,
  });

  const cfg = useMemo(
    () => (progression.data ? buildLineConfig(progression.data) : null),
    [progression.data],
  );

  const tableRows = useMemo<Array<{ quarter: string; avg: number }>>(() => {
    if (!progression.data) return [];
    return progression.data.labels.map((label, i) => ({
      quarter: label,
      avg: progression.data!.values[i] ?? 0,
    }));
  }, [progression.data]);

  const hasData = tableRows.length > 0;

  return (
    <InsightsScaffold
      controls={
        // Indicator picker — docked at the top; only the content below scrolls.
        <Dropdown
          value={selectedId}
          options={dropdownOptions}
          onChange={(e) => setSelectedId(e.value as string)}
          placeholder={t('pickIndicator')}
          loading={indicators.isLoading}
          filter
          style={{ minWidth: 280, fontSize: 13 }}
        />
      }
    >
      {/* No indicator selected */}
      {!selectedId && <EmptyState message={t('noIndicatorSelected')} />}

      {/* Error loading progression */}
      {selectedId && progression.isError && (
        <div style={{ color: 'var(--color-danger, #dc2626)', fontSize: 13, padding: 12 }}>
          {t('loadError')}
        </div>
      )}

      {/* Data: chart + table */}
      {selectedId && !progression.isError && (
        <>
          {hasData && cfg ? (
            <>
              <h2 style={S.sectionTitle}>{t('chartTitle')}</h2>
              <div style={S.chartWrap}>
                <PrimeChart type={cfg.type} data={cfg.data} options={cfg.options} />
              </div>
            </>
          ) : (
            !progression.isLoading && <EmptyState message={t('empty')} />
          )}

          <div style={{ marginTop: 24 }}>
            <DataTable
              value={tableRows}
              loading={progression.isLoading}
              size="small"
              stripedRows
              emptyMessage={<EmptyState message={t('empty')} />}
              style={{ fontSize: 13 }}
            >
              <Column field="quarter" header={t('col.quarter')} style={{ minWidth: 140 }} />
              <Column
                field="avg"
                header={t('col.avgValue')}
                body={(row: { quarter: string; avg: number }) => row.avg.toFixed(2)}
                style={{ minWidth: 120 }}
              />
            </DataTable>
          </div>
        </>
      )}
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
    marginBottom: 24,
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '48px 0',
  },
};
