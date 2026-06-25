'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Chart as PrimeChart } from 'primereact/chart';
import { Chart as ChartJS, registerables } from 'chart.js';
import type { AgeGenderDistributionItem } from '@/lib/api/analytics';
import { fetchAgeGenderDistribution } from '@/lib/api/analytics';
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

// ── Constants ─────────────────────────────────────────────────────────────────

const AGE_ORDER = ['0-5', '6-11', '12-17', '18-24', '25-34', '35-44', '45-54', '55-64', '65+', '(unknown)'];

function isMale(g: string): boolean {
  return /male|masculin/i.test(g) && !/female|femenin/i.test(g);
}

function isFemale(g: string): boolean {
  return /female|femenin/i.test(g);
}

// ── Table row type ─────────────────────────────────────────────────────────────

interface AgeGroupRow {
  ageGroup: string;
  male: number;
  female: number;
  other: number;
  total: number;
}

// ── Main component ─────────────────────────────────────────────────────────────

export function AgeGenderClient() {
  const t = useTranslations('insights.ageGender');

  const { data, isLoading, isError } = useQuery<{ rows: AgeGenderDistributionItem[] }>({
    queryKey: ['insights', 'age-gender-distribution'],
    queryFn: () => fetchAgeGenderDistribution(),
    staleTime: 60_000,
  });

  const rows = data?.rows ?? [];

  const kpis = useMemo(() => {
    const total = rows.reduce((s, r) => s + r.count, 0);
    const male = rows.filter((r) => isMale(r.genderCt)).reduce((s, r) => s + r.count, 0);
    const female = rows.filter((r) => isFemale(r.genderCt)).reduce((s, r) => s + r.count, 0);
    const other = total - male - female;
    return { total, male, female, other };
  }, [rows]);

  // Group by ageGroup
  const grouped = useMemo(() => {
    const map = new Map<string, AgeGroupRow>();
    for (const r of rows) {
      const existing = map.get(r.ageGroup) ?? { ageGroup: r.ageGroup, male: 0, female: 0, other: 0, total: 0 };
      if (isMale(r.genderCt)) {
        existing.male += r.count;
      } else if (isFemale(r.genderCt)) {
        existing.female += r.count;
      } else {
        existing.other += r.count;
      }
      existing.total += r.count;
      map.set(r.ageGroup, existing);
    }
    // Sort by AGE_ORDER
    return AGE_ORDER.filter((ag) => map.has(ag))
      .map((ag) => map.get(ag)!)
      .concat([...map.values()].filter((r) => !AGE_ORDER.includes(r.ageGroup)));
  }, [rows]);

  const pyramidCfg = useMemo(() => {
    const ageGroups = grouped.map((r) => r.ageGroup);
    const maleValues = grouped.map((r) => r.male);
    const femaleValues = grouped.map((r) => r.female);
    return {
      type: 'bar' as const,
      data: {
        labels: ageGroups,
        datasets: [
          {
            label: t('male'),
            data: maleValues.map((v) => -v),
            backgroundColor: '#3b82f6',
            borderRadius: 4,
          },
          {
            label: t('female'),
            data: femaleValues,
            backgroundColor: '#ec4899',
            borderRadius: 4,
          },
        ],
      },
      options: {
        indexAxis: 'y' as const,
        responsive: true,
        maintainAspectRatio: false,
        animation: false as const,
        plugins: {
          legend: { display: true, position: 'bottom' as const },
        },
        scales: {
          x: {
            stacked: false,
            ticks: {
              callback: (v: number | string) => Math.abs(Number(v)).toString(),
              font: { size: 11, family: 'Inter' },
              color: '#6b7280',
            },
            grid: { color: '#f1f5f9' },
          },
          y: {
            grid: { display: false },
            ticks: { font: { size: 11, family: 'Inter' }, color: '#6b7280' },
          },
        },
      },
    };
  }, [grouped, t]);

  if (isError) {
    return <div style={{ color: 'var(--color-danger)' }}>{t('loadError')}</div>;
  }

  const emptyNode = (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '32px 0' }}>
      <i className="pi pi-users" style={{ fontSize: 28, color: 'var(--color-muted)', marginBottom: 6 }} />
      <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>{t('empty')}</p>
    </div>
  );

  return (
    <InsightsScaffold>
      {/* KPI row */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
        <KpiTile label={t('kpi.total')} value={kpis.total} />
        <KpiTile label={t('kpi.male')} value={kpis.male} />
        <KpiTile label={t('kpi.female')} value={kpis.female} />
        <KpiTile label={t('kpi.other')} value={kpis.other} />
      </div>

      {/* Pyramid chart */}
      <SectionHeading>{t('pyramidTitle')}</SectionHeading>
      <div style={{ height: Math.max(200, grouped.length * 32 + 60), marginBottom: 32 }}>
        {grouped.length > 0 ? (
          <PrimeChart
            type={pyramidCfg.type}
            data={pyramidCfg.data}
            options={pyramidCfg.options}
            style={{ height: '100%' }}
          />
        ) : isLoading ? null : emptyNode}
      </div>

      {/* Data table */}
      <DataTable
        value={grouped}
        loading={isLoading}
        size="small"
        stripedRows
        emptyMessage={emptyNode}
        style={{ fontSize: 13 }}
      >
        <Column field="ageGroup" header={t('col.ageGroup')} style={{ minWidth: 100 }} />
        <Column field="male" header={t('col.male')} style={{ minWidth: 80 }} />
        <Column field="female" header={t('col.female')} style={{ minWidth: 80 }} />
        <Column field="other" header={t('col.other')} style={{ minWidth: 80 }} />
        <Column field="total" header={t('col.total')} style={{ minWidth: 80 }} />
      </DataTable>
    </InsightsScaffold>
  );
}
