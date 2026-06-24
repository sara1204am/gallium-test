'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { Chart } from 'primereact/chart';
import { Chart as ChartJS, registerables } from 'chart.js';
import { EmptyState } from '@/components/EmptyState';
import { listBeneficiaryMeasurements, type MeasurementDto } from '@/lib/api/outcome';

ChartJS.register(...registerables);

interface Props {
  beneficiaryId: string;
  riskLevelCt?: string | null;
}

type RiskLevel = 'none' | 'low' | 'medium' | 'high' | 'critical';

function getRiskClasses(level: string | null | undefined): string {
  switch (level) {
    case 'low': return 'bg-green-100 text-green-800';
    case 'medium': return 'bg-amber-100 text-amber-800';
    case 'high': return 'bg-orange-100 text-orange-800';
    case 'critical': return 'bg-red-100 text-red-800';
    default: return 'bg-slate-100 text-slate-600'; // none or unknown
  }
}

function isRiskLevel(v: string): v is RiskLevel {
  return ['none', 'low', 'medium', 'high', 'critical'].includes(v);
}

interface SummaryItem {
  indicatorId: string;
  indicatorCode: string;
  indicatorName: string;
  latestValueCode: string | null;
  latestMeasuredOn: string | null;
  count: number;
}

function deriveSummary(rows: MeasurementDto[]): SummaryItem[] {
  const map = new Map<string, MeasurementDto[]>();
  for (const r of rows) {
    const g = map.get(r.indicatorId) ?? [];
    g.push(r);
    map.set(r.indicatorId, g);
  }
  const out: SummaryItem[] = [];
  for (const [indicatorId, group] of map) {
    const sorted = [...group].sort((a, b) => b.measuredOn.localeCompare(a.measuredOn));
    const latest = sorted[0];
    out.push({
      indicatorId,
      indicatorCode: latest?.indicatorCode ?? '',
      indicatorName: latest?.indicatorName ?? '',
      latestValueCode: latest?.valueCode ?? null,
      latestMeasuredOn: latest?.measuredOn.slice(0, 10) ?? null,
      count: group.length,
    });
  }
  return out.sort((a, b) => a.indicatorName.localeCompare(b.indicatorName));
}

interface TrendDataset {
  scaleCode: string;
  points: Array<{ measuredOn: string; valueNum: number | null; valueCode: string | null }>;
}

function deriveTrend(rows: MeasurementDto[], indicatorId: string): TrendDataset[] {
  const filtered = rows.filter((r) => r.indicatorId === indicatorId);
  const byScale = new Map<string, typeof filtered>();
  for (const r of filtered) {
    const g = byScale.get(r.scaleCode) ?? [];
    g.push(r);
    byScale.set(r.scaleCode, g);
  }
  return [...byScale.entries()].map(([scaleCode, pts]) => ({
    scaleCode,
    points: [...pts].sort((a, b) => a.measuredOn.localeCompare(b.measuredOn)).map((p) => ({
      measuredOn: p.measuredOn.slice(0, 10),
      valueNum: p.valueNum,
      valueCode: p.valueCode,
    })),
  }));
}

const LINE_COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6', '#ef4444'];

export function OutcomesTab({ beneficiaryId, riskLevelCt }: Props) {
  const t = useTranslations('beneficiaries.outcomes');
  const tRisk = useTranslations('beneficiaries.risk');

  const [rows, setRows] = useState<MeasurementDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedIndicatorId, setSelectedIndicatorId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await listBeneficiaryMeasurements(beneficiaryId);
      setRows(res.rows);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t('loadError'));
    }
  }, [beneficiaryId, t]);

  useEffect(() => { void load(); }, [load]);

  const summary = useMemo(() => (rows ? deriveSummary(rows) : []), [rows]);

  const indicatorOptions = useMemo(
    () => summary.map((s) => ({ value: s.indicatorId, label: s.indicatorName || s.indicatorCode })),
    [summary],
  );

  const trendDatasets = useMemo(
    () => (rows && selectedIndicatorId ? deriveTrend(rows, selectedIndicatorId) : []),
    [rows, selectedIndicatorId],
  );

  const hasNumericData = trendDatasets.some((d) => d.points.some((p) => p.valueNum !== null));

  const chartData = useMemo(() => {
    if (!hasNumericData) return null;
    const allDates = [...new Set(trendDatasets.flatMap((d) => d.points.map((p) => p.measuredOn)))].sort();
    return {
      labels: allDates,
      datasets: trendDatasets.map((d, i) => ({
        label: d.scaleCode,
        data: allDates.map((date) => {
          const pt = d.points.find((p) => p.measuredOn === date);
          return pt?.valueNum ?? null;
        }),
        borderColor: LINE_COLORS[i % LINE_COLORS.length],
        backgroundColor: LINE_COLORS[i % LINE_COLORS.length] + '33',
        tension: 0.3,
        spanGaps: true,
      })),
    };
  }, [trendDatasets, hasNumericData]);

  const chartOptions = useMemo(() => ({
    responsive: true,
    // Without this, chart.js keeps its default 2:1 aspect ratio off the fixed
    // 280px wrapper height (~560px wide) and ignores the container width. Every
    // other chart in the app sets it false to fill the parent — match them.
    maintainAspectRatio: false,
    plugins: { legend: { position: 'bottom' as const } },
    scales: { y: { beginAtZero: false } },
  }), []);

  if (loadError) {
    return <p className="text-sm text-red-600">{loadError}</p>;
  }

  if (rows === null) {
    return <p className="text-sm text-[var(--color-muted)]">{t('loading')}</p>;
  }

  return (
    <div>
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-[17px] font-bold">{t('title')}</h2>
          <p className="m-0 mt-1 text-[13.5px] text-[var(--color-muted)]">{t('desc')}</p>
        </div>
        {/* Risk badge */}
        {riskLevelCt && (
          <div className="flex items-center gap-1.5">
            <span className="text-[13px] font-medium text-[var(--color-muted)]">{t('riskLabel')}:</span>
            <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[12.5px] font-semibold capitalize ${getRiskClasses(riskLevelCt)}`}>
              {isRiskLevel(riskLevelCt) ? tRisk(riskLevelCt) : riskLevelCt}
            </span>
          </div>
        )}
      </div>

      {/* Empty */}
      {rows.length === 0 && (
        <EmptyState icon="pi pi-chart-line" title={t('emptyTitle')} description={t('emptyDesc')} />
      )}

      {rows.length > 0 && (
        <>
          {/* Summary table */}
          <div className="mb-6 overflow-hidden rounded-xl border border-[var(--color-border)] bg-white shadow-sm">
            <div className="border-b border-[var(--color-border)] px-4 py-3">
              <h3 className="m-0 text-[15px] font-semibold">{t('tableTitle')}</h3>
            </div>
            <table className="w-full text-[13.5px]">
              <thead>
                <tr className="bg-[var(--color-surface-3,#f8fafc)] text-left text-[12px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                  <th className="px-4 py-2.5">{t('tableColIndicator')}</th>
                  <th className="px-4 py-2.5">{t('tableColLatestValue')}</th>
                  <th className="px-4 py-2.5">{t('tableColDate')}</th>
                  <th className="px-4 py-2.5 text-right">{t('tableColCount')}</th>
                </tr>
              </thead>
              <tbody>
                {summary.map((s) => (
                  <tr
                    key={s.indicatorId}
                    onClick={() => setSelectedIndicatorId(s.indicatorId === selectedIndicatorId ? null : s.indicatorId)}
                    className={`cursor-pointer border-t border-[var(--color-border)] transition-colors ${s.indicatorId === selectedIndicatorId ? 'bg-[var(--color-primary-soft,#eff4ff)]' : 'hover:bg-[var(--color-surface-3,#f8fafc)]'}`}
                  >
                    <td className="px-4 py-2.5 font-medium">{s.indicatorName || s.indicatorCode}</td>
                    <td className="px-4 py-2.5 text-[var(--color-fg-2,#334155)]">{s.latestValueCode ?? '—'}</td>
                    <td className="px-4 py-2.5 text-[var(--color-muted)]">{s.latestMeasuredOn ?? '—'}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{s.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Trend chart / readings */}
          <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <h3 className="m-0 text-[15px] font-semibold">{t('chartTitle')}</h3>
              <Dropdown
                inputId="outcomes-indicator-select"
                aria-label={t('selectIndicatorPlaceholder')}
                value={selectedIndicatorId}
                onChange={(e) => setSelectedIndicatorId(e.value as string | null)}
                options={indicatorOptions}
                optionLabel="label"
                optionValue="value"
                placeholder={t('selectIndicatorPlaceholder')}
                className="ml-auto w-[220px]"
              />
            </div>

            {!selectedIndicatorId && (
              <p className="py-8 text-center text-sm text-[var(--color-muted)]">{t('selectIndicatorPlaceholder')}</p>
            )}

            {selectedIndicatorId && trendDatasets.length === 0 && (
              <p className="py-8 text-center text-sm text-[var(--color-muted)]">{t('chartNoData')}</p>
            )}

            {selectedIndicatorId && trendDatasets.length > 0 && hasNumericData && chartData && (
              <Chart type="line" data={chartData} options={chartOptions} className="h-[280px]" />
            )}

            {selectedIndicatorId && trendDatasets.length > 0 && !hasNumericData && (
              <table className="w-full text-[13.5px]">
                <thead>
                  <tr className="bg-[var(--color-surface-3,#f8fafc)] text-left text-[12px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                    <th className="px-4 py-2">{t('tableColDate')}</th>
                    <th className="px-4 py-2">{t('tableColLatestValue')}</th>
                  </tr>
                </thead>
                <tbody>
                  {trendDatasets.flatMap((d) =>
                    d.points.map((p, i) => (
                      <tr key={`${d.scaleCode}-${i}`} className="border-t border-[var(--color-border)]">
                        <td className="px-4 py-2">{p.measuredOn}</td>
                        <td className="px-4 py-2">{p.valueCode ?? '—'}</td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
