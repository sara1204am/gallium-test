'use client';

/**
 * MonthlyStatsClient — Insights Report 7.
 *
 * Renders:
 *   - A month picker whose selection drives month-scoped KPI numbers
 *     (new beneficiaries, enrollments started/closed, forms approved, activity hours)
 *   - Current-snapshot sections (not month-dependent):
 *       Cases by status, Enrollments by service, Age & gender distribution
 *
 * A "Print / PDF" button triggers window.print(). A <style> block in
 * this component provides @media print rules that hide the app chrome.
 */

import { useState, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Calendar } from 'primereact/calendar';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Button } from 'primereact/button';
import type { Nullable } from 'primereact/ts-helpers';
import type { ChartData } from '@ga10/shared';
import type { AgeGenderDistributionItem, MonthlyStatsDto } from '@/lib/api/analytics';
import {
  fetchCasesByStatus,
  fetchEnrollmentsByService,
  fetchAgeGenderDistribution,
  fetchMonthlyStats,
} from '@/lib/api/analytics';
import { localizeChart } from '../_lib/localize-labels';
import { InsightsScaffold } from '../_lib/insights-scaffold';

// ── Print styles ───────────────────────────────────────────────────────────────
const PRINT_STYLES = `
@media print {
  /* 1. Hide all app chrome + fixed overlays so only the report prints. The app
     topbar is a classed <header>; the report's own title header is inline-styled
     (no class) and survives. [class~="fixed"] matches the Tailwind fixed
     utility token — the PWA install banner + floating FABs — without touching
     the report or its title. */
  nav, aside, header[class], [data-testid="app-sidebar"],
  [class*="sidebar"], [class*="topbar"], [class*="nav-"],
  [class*="fab"], [class~="fixed"], [class*="nextjs"], [id*="nextjs"],
  .p-sidebar, .p-menubar, .no-print {
    display: none !important;
  }

  /* 2. The app shell + report shell wrap the report in fixed-height (h-screen /
     flex:1) overflow:hidden flex columns that clip the printout to one screen.
     Flatten the report's whole ancestor chain to plain, auto-height block flow
     (targeted by class — the page body div carries .ms-print-shell) so the
     report stays in normal flow and paginates reliably across pages. */
  html, body, main,
  [class*="h-screen"], [class*="overflow-hidden"], [class*="overflow-y-auto"],
  .ms-print-shell, .ins-scaffold, .ins-scroll, .ins-fill {
    display: block !important;
    width: auto !important;
    height: auto !important;
    min-height: 0 !important;
    max-height: none !important;
    overflow: visible !important;
    position: static !important;
    flex: none !important;
    transform: none !important;
    background: #fff !important;
  }

  .print-container { padding: 0 !important; overflow: visible !important; }
  .print-section { page-break-inside: avoid; break-inside: avoid; }
}
`;

// ── Helpers ────────────────────────────────────────────────────────────────────

function prevMonth(): Date {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return d;
}

function labelMonth(d: Date): string {
  return new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'long' }).format(d);
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function SectionHeader({ label }: { label: string }) {
  return (
    <h2 style={{ margin: '24px 0 10px', fontSize: 15, fontWeight: 600, color: 'var(--color-fg)' }}>
      {label}
    </h2>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div style={S.emptyState}>
      <i className="pi pi-inbox" style={{ fontSize: 28, color: 'var(--color-muted)', marginBottom: 6 }} />
      <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>{message}</p>
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  return <div style={{ padding: 12, color: 'var(--color-danger, #dc2626)', fontSize: 13 }}>{message}</div>;
}

// ── Month-scoped KPI tile ─────────────────────────────────────────────────────

function KpiTile({ label, value }: { label: string; value: string | number }) {
  return (
    <div style={S.kpiTile}>
      <div style={S.kpiLabel}>{label}</div>
      <div style={S.kpiValue}>{value}</div>
    </div>
  );
}

// ── Month-scoped KPI section ──────────────────────────────────────────────────

interface MonthKpisProps {
  data: MonthlyStatsDto | undefined;
  isLoading: boolean;
  isError: boolean;
  errorMsg: string;
  labels: {
    newBeneficiaries: string;
    enrollmentsStarted: string;
    enrollmentsClosed: string;
    formsApproved: string;
    activityHours: string;
  };
}

function MonthKpis({ data, isLoading, isError, errorMsg, labels }: MonthKpisProps) {
  if (isError) return <ErrorState message={errorMsg} />;
  if (isLoading || !data) {
    return (
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} style={{ ...S.kpiTile, minWidth: 120, background: 'var(--color-border)' }} />
        ))}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      <KpiTile label={labels.newBeneficiaries} value={data.newBeneficiaries} />
      <KpiTile label={labels.enrollmentsStarted} value={data.enrollmentsStarted} />
      <KpiTile label={labels.enrollmentsClosed} value={data.enrollmentsClosed} />
      <KpiTile label={labels.formsApproved} value={data.formsApproved} />
      <KpiTile label={labels.activityHours} value={data.activityHours.toFixed(1)} />
    </div>
  );
}

// ── ChartDataTable helper ─────────────────────────────────────────────────────

interface ChartDataTableProps {
  data: ChartData | undefined;
  isLoading: boolean;
  isError: boolean;
  col1Header: string;
  col2Header: string;
  errorMsg: string;
  emptyMsg: string;
  col2Formatter?: (v: number) => string;
}

function ChartDataTable({
  data,
  isLoading,
  isError,
  col1Header,
  col2Header,
  errorMsg,
  emptyMsg,
  col2Formatter,
}: ChartDataTableProps) {
  if (isError) return <ErrorState message={errorMsg} />;
  const rows =
    data?.labels?.map((label: string, i: number) => ({
      label,
      value: data.values[i] ?? 0,
    })) ?? [];
  return (
    <DataTable
      value={rows}
      loading={isLoading}
      size="small"
      stripedRows
      emptyMessage={<EmptyState message={emptyMsg} />}
      style={{ fontSize: 13 }}
    >
      <Column field="label" header={col1Header} style={{ minWidth: 160 }} />
      <Column
        field="value"
        header={col2Header}
        body={(row: { label: string; value: number }) =>
          col2Formatter ? col2Formatter(row.value) : String(row.value)
        }
        style={{ minWidth: 100 }}
      />
    </DataTable>
  );
}

// ── Age/Gender table ───────────────────────────────────────────────────────────

interface AgeGenderTableProps {
  data: { rows: AgeGenderDistributionItem[] } | undefined;
  isLoading: boolean;
  isError: boolean;
  col: { ageGroup: string; gender: string; count: string };
  errorMsg: string;
  emptyMsg: string;
}

function AgeGenderTable({ data, isLoading, isError, col, errorMsg, emptyMsg }: AgeGenderTableProps) {
  if (isError) return <ErrorState message={errorMsg} />;
  const rows = data?.rows ?? [];
  return (
    <DataTable
      value={rows}
      loading={isLoading}
      size="small"
      stripedRows
      emptyMessage={<EmptyState message={emptyMsg} />}
      style={{ fontSize: 13 }}
    >
      <Column field="ageGroup" header={col.ageGroup} style={{ minWidth: 120 }} />
      <Column field="genderCt" header={col.gender} style={{ minWidth: 100 }} />
      <Column field="count" header={col.count} style={{ minWidth: 80 }} />
    </DataTable>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export function MonthlyStatsClient() {
  const t = useTranslations('insights.monthlyStats');
  const tEnums = useTranslations('insights.enums');
  const [month, setMonth] = useState<Nullable<Date>>(prevMonth());

  const selectedYear = month ? month.getFullYear() : new Date().getFullYear();
  const selectedMonth = month ? month.getMonth() + 1 : new Date().getMonth();

  const monthStats = useQuery<MonthlyStatsDto>({
    queryKey: ['insights', 'monthly-stats', selectedYear, selectedMonth],
    queryFn: () => fetchMonthlyStats(selectedYear, selectedMonth),
    staleTime: 60_000,
  });

  const casesByStatusQuery = useQuery<ChartData>({
    queryKey: ['insights', 'cases-by-status'],
    queryFn: () => fetchCasesByStatus(),
    staleTime: 60_000,
  });

  const enrollments = useQuery<ChartData>({
    queryKey: ['insights', 'enrollments-by-service'],
    queryFn: () => fetchEnrollmentsByService(),
    staleTime: 60_000,
  });

  const ageGender = useQuery<{ rows: AgeGenderDistributionItem[] }>({
    queryKey: ['insights', 'age-gender-distribution'],
    queryFn: () => fetchAgeGenderDistribution(),
    staleTime: 60_000,
  });

  // Translate fixed-enum case status labels (open/closed/archived/(none)) to the user's locale.
  const localizedCasesByStatus = useMemo(
    () =>
      casesByStatusQuery.data
        ? localizeChart(casesByStatusQuery.data, 'caseStatus', tEnums)
        : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [casesByStatusQuery.data],
  );

  const col = {
    status: t('col.status'),
    count: t('col.count'),
    service: t('col.service'),
    enrollments: t('col.enrollments'),
    ageGroup: t('col.ageGroup'),
    gender: t('col.gender'),
  };

  const empty = t('empty');
  const loadError = t('loadError');

  const monthKpiLabels = {
    newBeneficiaries: t('kpi.newBeneficiaries'),
    enrollmentsStarted: t('kpi.enrollmentsStarted'),
    enrollmentsClosed: t('kpi.enrollmentsClosed'),
    formsApproved: t('kpi.formsApproved'),
    activityHours: t('kpi.activityHours'),
  };

  return (
    <InsightsScaffold
      controls={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={S.pickerWrap}>
            <Calendar
              value={month}
              onChange={(e) => setMonth(e.value ?? null)}
              view="month"
              dateFormat="MM yy"
              showButtonBar
              style={{ fontSize: 13 }}
              placeholder={t('pickMonth')}
            />
            {month && (
              <span style={{ fontSize: 13, color: 'var(--color-muted)', marginLeft: 8 }}>
                {labelMonth(month)}
              </span>
            )}
          </div>
          <Button
            label={t('printBtn')}
            icon="pi pi-print"
            size="small"
            outlined
            onClick={() => window.print()}
          />
        </div>
      }
    >
      {/* Inject print styles */}
      <style>{PRINT_STYLES}</style>

      {/* Printable content */}
      <div className="print-container">
        {/* Month-scoped KPIs */}
        <div className="print-section">
          <SectionHeader
            label={month ? `${t('sectionMonthKpis')} — ${labelMonth(month)}` : t('sectionMonthKpis')}
          />
          <MonthKpis
            data={monthStats.data}
            isLoading={monthStats.isLoading}
            isError={monthStats.isError}
            errorMsg={loadError}
            labels={monthKpiLabels}
          />
        </div>

        {/* Snapshot sections — not month-dependent */}
        <SectionHeader label={t('sectionSnapshot')} />

        {/* Section 1 — Cases by status (snapshot) */}
        <div className="print-section">
          <SectionHeader label={t('sectionCasesByStatus')} />
          <ChartDataTable
            data={localizedCasesByStatus}
            isLoading={casesByStatusQuery.isLoading}
            isError={casesByStatusQuery.isError}
            col1Header={col.status}
            col2Header={col.count}
            errorMsg={loadError}
            emptyMsg={empty}
          />
        </div>

        {/* Section 2 — Enrollments by service (snapshot) */}
        <div className="print-section">
          <SectionHeader label={t('sectionEnrollments')} />
          <ChartDataTable
            data={enrollments.data}
            isLoading={enrollments.isLoading}
            isError={enrollments.isError}
            col1Header={col.service}
            col2Header={col.enrollments}
            errorMsg={loadError}
            emptyMsg={empty}
          />
        </div>

        {/* Section 3 — Age & gender distribution (snapshot) */}
        <div className="print-section">
          <SectionHeader label={t('sectionDemographics')} />
          <AgeGenderTable
            data={ageGender.data}
            isLoading={ageGender.isLoading}
            isError={ageGender.isError}
            col={{ ageGroup: col.ageGroup, gender: col.gender, count: col.count }}
            errorMsg={loadError}
            emptyMsg={empty}
          />
        </div>
      </div>
    </InsightsScaffold>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  pickerWrap: {
    display: 'flex',
    alignItems: 'center',
    gap: 0,
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '32px 0',
  },
  kpiTile: {
    background: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    borderRadius: 8,
    padding: '14px 18px',
    minWidth: 140,
  },
  kpiLabel: {
    fontSize: 11,
    color: 'var(--color-muted)',
    marginBottom: 4,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.05em',
  },
  kpiValue: {
    fontSize: 24,
    fontWeight: 700,
    color: 'var(--color-fg)',
  },
};
