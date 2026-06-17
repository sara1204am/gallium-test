'use client';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Chart } from 'chart.js/auto';

interface ActiveWorker {
  jobId: string | null;
  progress: number;
  templateId: string | null;
  output: string | null;
}

interface Metrics {
  jobsByStatus: { waiting: number; active: number; completed: number; failed: number; delayed: number };
  throughputLast24h: Array<{ hour: string; count: number }>;
  errorRate: number;
  totalLast24h: number;
  failedLast24h: number;
  avgGenerationMs: number;
  avgGenerationMsByType: Record<string, number>;
  activeWorkers: ActiveWorker[];
  cache: { hits: number; misses: number; hitRate: number };
}

function formatDuration(ms: number): string {
  if (!ms) return '—';
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`;
}

function KpiCard({ label, value, icon, color }: { label: string; value: number | string; icon: string; color: string }) {
  return (
    <div className="flex items-center gap-4 p-5 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)]">
      <div className={`w-10 h-10 rounded-full flex items-center justify-center ${color}`}>
        <i className={`pi ${icon} text-white text-lg`} />
      </div>
      <div>
        <p className="text-2xl font-bold">{value}</p>
        <p className="text-xs text-[var(--color-muted)]">{label}</p>
      </div>
    </div>
  );
}

export function QueueMonitorClient() {
  const t = useTranslations('reports.admin.monitor');
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [loading, setLoading] = useState(true);
  const chartRef = useRef<HTMLCanvasElement>(null);
  const chartInstance = useRef<Chart | null>(null);

  useEffect(() => {
    void fetch('/api/reports/admin/metrics', { credentials: 'include' })
      .then((r) => r.json() as Promise<Metrics>)
      .then((data) => { setMetrics(data); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!metrics || !chartRef.current) return;

    chartInstance.current?.destroy();
    chartInstance.current = new Chart(chartRef.current, {
      type: 'bar',
      data: {
        labels: metrics.throughputLast24h.map((r) =>
          new Date(r.hour).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        ),
        datasets: [{
          label: t('chart.label'),
          data: metrics.throughputLast24h.map((r) => r.count),
          backgroundColor: 'rgba(var(--color-primary-rgb, 99,102,241), 0.6)',
          borderRadius: 4,
        }],
      },
      options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } },
      },
    });

    return () => { chartInstance.current?.destroy(); };
  }, [metrics, t]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-[var(--color-muted)]">
        <i className="pi pi-spin pi-spinner mr-2" /> {t('loading')}
      </div>
    );
  }

  if (!metrics) return <p className="text-[var(--color-danger)]">{t('error')}</p>;

  const { jobsByStatus, errorRate } = metrics;

  return (
    <div className="flex flex-col gap-6">
      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label={t('kpi.waiting')} value={jobsByStatus.waiting} icon="pi-clock" color="bg-amber-500" />
        <KpiCard label={t('kpi.active')} value={jobsByStatus.active} icon="pi-spin pi-spinner" color="bg-blue-500" />
        <KpiCard label={t('kpi.completedToday')} value={metrics.totalLast24h - metrics.failedLast24h} icon="pi-check-circle" color="bg-green-500" />
        <KpiCard label={t('kpi.failedToday')} value={metrics.failedLast24h} icon="pi-times-circle" color="bg-red-500" />
        <KpiCard label={t('kpi.avgTime')} value={formatDuration(metrics.avgGenerationMs)} icon="pi-stopwatch" color="bg-indigo-500" />
      </div>

      {/* Active workers + live progress */}
      <div className="p-5 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)]">
        <h2 className="text-sm font-semibold mb-3">{t('activeWorkers.title')}</h2>
        {metrics.activeWorkers.length === 0 ? (
          <p className="text-sm text-[var(--color-muted)]">{t('activeWorkers.empty')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {metrics.activeWorkers.map((w, i) => (
              <li key={w.jobId ?? `worker-${i}`} className="flex items-center gap-3">
                <span className="font-mono text-xs text-[var(--color-muted)] w-28 truncate" title={w.jobId ?? ''}>
                  {t('activeWorkers.job')} {w.jobId ?? '—'}
                </span>
                <div className="flex-1 h-2 rounded bg-[var(--color-surface)] overflow-hidden">
                  <div className="h-full bg-[var(--color-primary)]" style={{ width: `${w.progress}%` }} />
                </div>
                <span className="text-xs text-[var(--color-muted)] w-12 text-right">{w.progress}%</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Error rate + cache hit rate */}
      <div className="flex flex-wrap items-center gap-6 p-4 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)]">
        <span className="flex items-center gap-2 text-sm">
          <i className="pi pi-chart-line text-[var(--color-primary)]" />
          {t('errorRate')}: <strong>{errorRate}%</strong>
        </span>
        <span className="flex items-center gap-2 text-sm">
          <i className="pi pi-bolt text-[var(--color-primary)]" />
          {t('cacheHitRate')}: <strong>{metrics.cache.hitRate}%</strong>
          <span className="text-xs text-[var(--color-muted)]">({metrics.cache.hits}/{metrics.cache.hits + metrics.cache.misses})</span>
        </span>
      </div>

      {/* Throughput chart */}
      <div className="p-5 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)]">
        <h2 className="text-sm font-semibold mb-4">{t('chart.title')}</h2>
        {metrics.throughputLast24h.length > 0 ? (
          <canvas ref={chartRef} />
        ) : (
          <p className="text-center text-[var(--color-muted)] py-8 text-sm">{t('chart.noData')}</p>
        )}
      </div>
    </div>
  );
}
