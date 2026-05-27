'use client';

import { useState, useMemo } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Chart } from 'primereact/chart';
import { Button } from 'primereact/button';
import { SelectButton } from 'primereact/selectbutton';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';
import { Card } from 'primereact/card';
import { useTranslations } from 'next-intl';

interface AnalyticsData {
  total: number;
  byStatus: Array<{ status: string; _count: number }>;
  byPriority: Array<{ priority: string; _count: number }>;
  bySeverity: Array<{ severity: string; _count: number }>;
  resolvedWeek: number;
  byRoute: Array<{ pageUrl: string; _count: number }>;
  byWeek?: Array<{ week: string; _count: number }>;
  aiAnalysis?: string | null;
}

interface GenerateJobResponse {
  jobId: string;
}

function parseAiAnalysis(raw: unknown): string | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed === 'string') return parsed;
      return JSON.stringify(parsed, null, 2);
    } catch {
      return raw;
    }
  }
  return JSON.stringify(raw, null, 2);
}

function KpiCard({ icon, value, label, color }: { icon: string; value: number; label: string; color: string }) {
  return (
    <Card className="text-center">
      <div className="flex flex-col items-center gap-1">
        <i className={`pi ${icon} text-2xl mb-1`} style={{ color }} />
        <div className="text-3xl font-bold">{value}</div>
        <div className="text-sm text-muted">{label}</div>
      </div>
    </Card>
  );
}

export default function BugReportAnalytics() {
  const t = useTranslations('adminBugReports');
  const [period, setPeriod] = useState(30);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const dateRange = useMemo(() => {
    if (period === -1 && customFrom && customTo) {
      return { from: customFrom, to: customTo };
    }
    const to = new Date().toISOString();
    const from = new Date(Date.now() - period * 24 * 60 * 60 * 1000).toISOString();
    return { from, to };
  }, [period, customFrom, customTo]);

  const {
    data,
    isLoading,
    error,
    refetch,
  } = useQuery<AnalyticsData>({
    queryKey: ['bug-analytics', dateRange],
    queryFn: async () => {
      const res = await fetch(
        `/api/admin/bug-reports/analytics?from=${dateRange.from}&to=${dateRange.to}`,
        { credentials: 'include' },
      );
      if (!res.ok) throw new Error('Failed');
      const json: AnalyticsData = await res.json();
      if (json.aiAnalysis) {
        json.aiAnalysis = parseAiAnalysis(json.aiAnalysis);
      }
      return json;
    },
    enabled: period !== -1 || !!(customFrom && customTo),
  });

  const aiMutation = useMutation<GenerateJobResponse, Error, void>({
    mutationFn: async () => {
      const res = await fetch('/api/admin/bug-reports/analytics/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ dateRange }),
      });
      if (!res.ok) throw new Error('Failed');
      return res.json();
    },
    onSuccess: () => {
      setTimeout(() => refetch(), 3000);
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <ProgressSpinner />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-4 py-12">
        <Message severity="error" text={t('analytics.aiError')} />
        <Button label={t('analytics.aiRegenerate')} icon="pi pi-refresh" onClick={() => refetch()} />
      </div>
    );
  }

  if (!data || data.total === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-12">
        <Message severity="info" text={t('analytics.aiEmpty')} />
      </div>
    );
  }

  const statusCounts = data.byStatus.reduce(
    (acc, s) => { acc[s.status] = s._count; return acc; },
    {} as Record<string, number>,
  );
  const priorityCounts = data.byPriority.reduce(
    (acc, p) => { acc[p.priority || 'unknown'] = p._count; return acc; },
    {} as Record<string, number>,
  );

  const priorityChartData = {
    labels: [
      t('priority.low'),
      t('priority.medium'),
      t('priority.high'),
      t('priority.critical'),
    ],
    datasets: [{
      data: [
        priorityCounts.low || 0,
        priorityCounts.medium || 0,
        priorityCounts.high || 0,
        priorityCounts.critical || 0,
      ],
      backgroundColor: ['#3b82f6', '#d97706', '#dc2626', '#7c3aed'],
    }],
  };

  const statusChartData = {
    labels: [
      t('status.open'),
      t('status.in_progress'),
      t('status.resolved'),
      t('status.closed'),
      t('status.escalated'),
    ],
    datasets: [{
      data: [
        statusCounts.open || 0,
        statusCounts.in_progress || 0,
        statusCounts.resolved || 0,
        statusCounts.closed || 0,
        statusCounts.escalated || 0,
      ],
      backgroundColor: ['#3b82f6', '#d97706', '#16a34a', '#6b7280', '#7c3aed'],
    }],
  };

  const routeChartData = {
    labels: data.byRoute.slice(0, 10).map(
      (r) => r.pageUrl?.split('/').pop() || r.pageUrl || '?',
    ),
    datasets: [{
      data: data.byRoute.slice(0, 10).map((r) => r._count),
      backgroundColor: '#3b82f6',
    }],
  };

  const trendChartData = data.byWeek
    ? {
        labels: data.byWeek.map((w) => w.week),
        datasets: [{
          label: t('analytics.chartTrend'),
          data: data.byWeek.map((w) => w._count),
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59,130,246,0.1)',
          fill: true,
          tension: 0.3,
        }],
      }
    : null;

  const periodOptions = [
    { label: t('analytics.period7d'), value: 7 },
    { label: t('analytics.period30d'), value: 30 },
    { label: t('analytics.period90d'), value: 90 },
    { label: t('analytics.periodCustom'), value: -1 },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <SelectButton
          value={period}
          onChange={(e) => setPeriod(e.value)}
          options={periodOptions}
        />
        {period === -1 && (
          <div className="flex gap-2">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="border rounded px-2 py-1 text-sm"
            />
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="border rounded px-2 py-1 text-sm"
            />
          </div>
        )}
      </div>

      <div className="grid grid-cols-4 gap-4">
        <KpiCard icon="pi-list" value={data.total} label={t('analytics.kpiTotal')} color="#3b82f6" />
        <KpiCard icon="pi-exclamation-circle" value={statusCounts.open || 0} label={t('analytics.kpiOpen')} color="#dc2626" />
        <KpiCard icon="pi-spinner" value={statusCounts.in_progress || 0} label={t('analytics.kpiInProgress')} color="#d97706" />
        <KpiCard icon="pi-check-circle" value={data.resolvedWeek || 0} label={t('analytics.kpiResolvedWeek')} color="#16a34a" />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card title={t('analytics.chartByPriority')}>
          <Chart type="doughnut" data={priorityChartData} className="w-full" style={{ maxHeight: '300px' }} />
        </Card>
        <Card title={t('analytics.chartByStatus')}>
          <Chart type="doughnut" data={statusChartData} className="w-full" style={{ maxHeight: '300px' }} />
        </Card>
      </div>

      {trendChartData && (
        <Card title={t('analytics.chartTrend')}>
          <Chart type="line" data={trendChartData} className="w-full" style={{ maxHeight: '300px' }} />
        </Card>
      )}

      <Card title={t('analytics.chartByRoute')}>
        <Chart type="bar" data={{ labels: routeChartData.labels, datasets: routeChartData.datasets }} className="w-full" style={{ maxHeight: '300px' }} />
      </Card>

      <Card title={t('analytics.aiTitle')}>
        {data.aiAnalysis ? (
          <div className="prose prose-sm max-w-none">
            <pre className="whitespace-pre-wrap font-sans text-sm">{data.aiAnalysis}</pre>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 py-4">
            <p className="text-sm text-muted">{t('analytics.aiEmpty')}</p>
            <Button
              label={t('analytics.aiGenerate')}
              icon="pi pi-sparkles"
              onClick={() => aiMutation.mutate()}
              loading={aiMutation.isPending}
            />
          </div>
        )}
        {aiMutation.isError && (
          <Message severity="error" text={t('analytics.aiError')} className="mt-3" />
        )}
      </Card>
    </div>
  );
}
