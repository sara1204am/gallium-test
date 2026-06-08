'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Chart } from 'primereact/chart';
import { Card } from 'primereact/card';
import { Button } from 'primereact/button';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';
import { getCsrfToken } from '@/lib/api/client';

interface AnalyticsData {
  generatedAt: string;
  kpis: { total: number; open: number; inProgress: number; resolvedThisWeek: number };
  byPriority: Array<{ key: string; count: number }>;
  byStatus: Array<{ key: string; count: number }>;
  trend: Array<{ week: string; count: number }>;
  byRoute: Array<{ pageUrl: string; count: number }>;
  aiAnalysis: string | null;
  cached?: boolean;
}

export function BugReportAnalytics() {
  const t = useTranslations('adminBugReports.analytics');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  const load = () => {
    setError(null);
    fetch(`/api/admin/bug-reports/analytics`, { credentials: 'same-origin' })
      .then(async (r) => {
        if (!r.ok) throw new Error('http');
        const body = (await r.json()) as AnalyticsData;
        setData(body);
      })
      .catch(() => setError(t('aiError')));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const generate = async () => {
    setGenerating(true);
    try {
      const csrf = getCsrfToken();
      await fetch(`/api/admin/bug-reports/analytics/generate`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        body: JSON.stringify({}),
      });
    } finally {
      setGenerating(false);
      load();
    }
  };

  if (!data && !error) return <ProgressSpinner style={{ width: 48, height: 48 }} />;
  if (error) return <Message severity="error" text={error} />;
  if (!data) return null;

  const isEmpty = data.kpis.total === 0;
  if (isEmpty) return <Message severity="info" text={t('aiEmpty')} />;

  const priorityData = {
    labels: data.byPriority.map((p) => p.key),
    datasets: [{ data: data.byPriority.map((p) => p.count), backgroundColor: ['#16a34a', '#d97706', '#dc2626', '#7c3aed', '#94a3b8'] }],
  };
  const statusData = {
    labels: data.byStatus.map((p) => p.key),
    datasets: [{ data: data.byStatus.map((p) => p.count), backgroundColor: ['#facc15', '#3b82f6', '#16a34a', '#94a3b8', '#7c3aed'] }],
  };
  const trendData = {
    labels: data.trend.map((p) => new Date(p.week).toLocaleDateString()),
    datasets: [{ label: 'Reports', data: data.trend.map((p) => p.count), borderColor: '#2563eb', tension: 0.3 }],
  };
  const routeData = {
    labels: data.byRoute.map((p) => p.pageUrl || '—'),
    datasets: [{ label: 'Reports', data: data.byRoute.map((p) => p.count), backgroundColor: '#2563eb' }],
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <Card title={t('kpiTotal')}><span className="text-2xl font-semibold">{data.kpis.total}</span></Card>
        <Card title={t('kpiOpen')}><span className="text-2xl font-semibold text-red-600">{data.kpis.open}</span></Card>
        <Card title={t('kpiInProgress')}><span className="text-2xl font-semibold text-amber-600">{data.kpis.inProgress}</span></Card>
        <Card title={t('kpiResolvedWeek')}><span className="text-2xl font-semibold text-green-600">{data.kpis.resolvedThisWeek}</span></Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Card title={t('chartByPriority')}>
          <Chart type="doughnut" data={priorityData} style={{ maxHeight: 280 }} />
        </Card>
        <Card title={t('chartByStatus')}>
          <Chart type="doughnut" data={statusData} style={{ maxHeight: 280 }} />
        </Card>
      </div>

      <Card title={t('chartTrend')}>
        <Chart type="line" data={trendData} style={{ maxHeight: 320 }} />
      </Card>

      <Card title={t('chartByRoute')}>
        <Chart type="bar" data={routeData} options={{ indexAxis: 'y' }} style={{ maxHeight: 320 }} />
      </Card>

      <Card title={t('aiTitle')}>
        <div className="flex flex-col gap-2">
          {data.aiAnalysis ? (
            <pre className="whitespace-pre-wrap text-sm font-sans">{data.aiAnalysis}</pre>
          ) : (
            <p className="text-sm text-color-secondary">{t('aiEmpty')}</p>
          )}
          <div className="flex items-center gap-2">
            <Button
              label={data.aiAnalysis ? t('aiRegenerate') : t('aiGenerate')}
              icon="pi pi-sparkles"
              onClick={generate}
              loading={generating}
              size="small"
            />
            {data.aiAnalysis && (
              <span className="text-xs text-color-secondary">
                {t('aiLastAnalysis', { datetime: new Date(data.generatedAt).toLocaleString() })}
              </span>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
