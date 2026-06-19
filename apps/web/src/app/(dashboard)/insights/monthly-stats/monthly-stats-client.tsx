'use client';

/**
 * MonthlyStatsClient — Insights Report 7.
 *
 * Renders 4 sections for the selected month:
 *   - Cases by status   (fetchCasesByStatus — global snapshot, month filter N/A on endpoint)
 *   - Enrollments by service (fetchEnrollmentsByService)
 *   - Activity hours trend (fetchActivityHoursTrend)
 *   - Age & gender distribution (fetchAgeGenderDistribution)
 *
 * A "Print / PDF" button triggers window.print(). A <style> block in
 * this component provides @media print rules that hide the app chrome.
 */

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Calendar } from 'primereact/calendar';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Button } from 'primereact/button';
import type { Nullable } from 'primereact/ts-helpers';
import type { ChartData } from '@ga10/shared';
import type { AgeGenderDistributionItem } from '@/lib/api/analytics';
import {
  fetchCasesByStatus,
  fetchEnrollmentsByService,
  fetchActivityHoursTrend,
  fetchAgeGenderDistribution,
} from '@/lib/api/analytics';

// ── Print styles ───────────────────────────────────────────────────────────────
// Injected once via a <style> tag; hides the sidebar, topbar, and page chrome
// when the user prints or exports to PDF from the browser.
const PRINT_STYLES = `
@media print {
  /* Hide app shell navigation and header */
  nav, aside, header.app-header, [data-testid="app-sidebar"],
  [class*="sidebar"], [class*="topbar"], [class*="nav-"],
  .p-sidebar, .p-menubar, .no-print {
    display: none !important;
  }
  /* Expand the main content to full width */
  body, html, main {
    width: 100% !important;
    max-width: 100% !important;
    overflow: visible !important;
  }
  .print-container {
    padding: 0 !important;
    overflow: visible !important;
  }
  /* Force page break avoidance inside sections */
  .print-section {
    page-break-inside: avoid;
    break-inside: avoid;
  }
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
  const [month, setMonth] = useState<Nullable<Date>>(prevMonth());

  const casesByStatus = useQuery<ChartData>({
    queryKey: ['insights', 'cases-by-status'],
    queryFn: () => fetchCasesByStatus(),
    staleTime: 60_000,
  });

  const enrollments = useQuery<ChartData>({
    queryKey: ['insights', 'enrollments-by-service'],
    queryFn: () => fetchEnrollmentsByService(),
    staleTime: 60_000,
  });

  const activityHours = useQuery<ChartData>({
    queryKey: ['insights', 'activity-hours-trend'],
    queryFn: () => fetchActivityHoursTrend(),
    staleTime: 60_000,
  });

  const ageGender = useQuery<{ rows: AgeGenderDistributionItem[] }>({
    queryKey: ['insights', 'age-gender-distribution'],
    queryFn: () => fetchAgeGenderDistribution(),
    staleTime: 60_000,
  });

  const col = {
    status: t('col.status'),
    count: t('col.count'),
    service: t('col.service'),
    enrollments: t('col.enrollments'),
    week: t('col.week'),
    hours: t('col.hours'),
    ageGroup: t('col.ageGroup'),
    gender: t('col.gender'),
  };

  const empty = t('empty');
  const loadError = t('loadError');

  return (
    <>
      {/* Inject print styles */}
      <style>{PRINT_STYLES}</style>

      {/* Controls bar — hidden during print */}
      <div className="no-print" style={S.toolbar}>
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

      {/* Printable content */}
      <div className="print-container">
        {/* Section 1 — Cases by status */}
        <div className="print-section">
          <SectionHeader label={t('sectionCasesByStatus')} />
          <ChartDataTable
            data={casesByStatus.data}
            isLoading={casesByStatus.isLoading}
            isError={casesByStatus.isError}
            col1Header={col.status}
            col2Header={col.count}
            errorMsg={loadError}
            emptyMsg={empty}
          />
        </div>

        {/* Section 2 — Enrollments by service */}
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

        {/* Section 3 — Activity hours trend */}
        <div className="print-section">
          <SectionHeader label={t('sectionActivityHours')} />
          <ChartDataTable
            data={activityHours.data}
            isLoading={activityHours.isLoading}
            isError={activityHours.isError}
            col1Header={col.week}
            col2Header={col.hours}
            errorMsg={loadError}
            emptyMsg={empty}
            col2Formatter={(v) => v.toFixed(1)}
          />
        </div>

        {/* Section 4 — Age & gender distribution */}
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
    </>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16,
    flexShrink: 0,
  },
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
};
