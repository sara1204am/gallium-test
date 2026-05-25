'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { fullWidthPage } from '@/components/full-width-page';

interface HealthStatus {
  status: 'ok' | 'error';
  detail?: string;
}

interface QueueStat {
  name: string;
  waiting: number;
  active: number;
  failed: number;
  delayed: number;
  completed: number;
}

interface QueueData {
  queues: QueueStat[];
  ts: string;
}

const REFRESH_INTERVAL = 30_000;

export function HealthClient() {
  const t = useTranslations('adminPages');

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [queues, setQueues] = useState<QueueData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [healthRes, queuesRes] = await Promise.allSettled([
        fetch('/api/health', { credentials: 'include' }).then((r) => r.json() as Promise<HealthStatus>),
        fetch('/api/admin/queues', { credentials: 'include' }).then((r) => r.json() as Promise<QueueData>),
      ]);
      if (healthRes.status === 'fulfilled') setHealth(healthRes.value);
      else setHealth({ status: 'error', detail: t('health.unreachable') });
      if (queuesRes.status === 'fulfilled') setQueues(queuesRes.value);
    } catch {
      setLoadError(t('health.loadError'));
    } finally {
      setLoading(false);
      setLastRefresh(new Date());
    }
  }, [t]);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_INTERVAL);
    return () => clearInterval(timer);
  }, [load]);

  const dbOk = health?.status === 'ok';

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / Admin / {t('health.breadcrumb')}
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{t('health.title')}</h1>
          <button type="button" onClick={load} style={styles.refreshBtn} disabled={loading}>
            {loading ? t('health.refreshing') : t('health.refresh')}
          </button>
        </div>
        {lastRefresh && (
          <p style={styles.ts}>{t('health.lastRefreshed', { time: lastRefresh.toLocaleTimeString() })}</p>
        )}
      </header>

      {loadError && <div style={styles.error}>{loadError}</div>}

      {/* ── Status indicators ── */}
      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>{t('health.services')}</h2>
        <div style={styles.statusGrid}>
          <StatusCard
            label={t('health.database')}
            ok={dbOk}
            detail={health?.detail ?? (loading ? t('health.checking') : undefined)}
            operational={t('health.operational')}
            degraded={t('health.degraded')}
          />
          <StatusCard
            label={t('health.api')}
            ok={health !== null}
            detail={health === null && !loading ? t('health.unreachable') : undefined}
            operational={t('health.operational')}
            degraded={t('health.degraded')}
          />
          <StatusCard
            label={t('health.queues')}
            ok={queues !== null}
            detail={queues === null && !loading ? t('health.unreachable') : undefined}
            operational={t('health.operational')}
            degraded={t('health.degraded')}
          />
        </div>
      </section>

      {/* ── Queue depths ── */}
      {queues && (
        <section style={styles.section}>
          <h2 style={styles.sectionTitle}>{t('health.bullmqQueues')}</h2>
          <table style={styles.table}>
            <thead>
              <tr>
                {(
                  [
                    t('health.columns.queue'),
                    t('health.columns.active'),
                    t('health.columns.waiting'),
                    t('health.columns.delayed'),
                    t('health.columns.failed'),
                    t('health.columns.completed'),
                  ] as string[]
                ).map((h) => (
                  <th key={h} style={styles.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {queues.queues.map((q) => (
                <tr key={q.name} style={styles.tr}>
                  <td style={styles.td}><code style={{ fontSize: 12 }}>{q.name}</code></td>
                  <td style={{ ...styles.td, ...styles.tdNum, color: q.active > 0 ? '#2563eb' : undefined }}>{q.active}</td>
                  <td style={{ ...styles.td, ...styles.tdNum, color: q.waiting > 0 ? '#d97706' : undefined }}>{q.waiting}</td>
                  <td style={{ ...styles.td, ...styles.tdNum, color: q.delayed > 0 ? '#7c3aed' : undefined }}>{q.delayed}</td>
                  <td style={{ ...styles.td, ...styles.tdNum, color: q.failed > 0 ? '#dc2626' : undefined, fontWeight: q.failed > 0 ? 600 : undefined }}>{q.failed}</td>
                  <td style={{ ...styles.td, ...styles.tdNum, color: '#6b7280' }}>{q.completed}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={styles.ts}>
            {t('health.snapshotTaken', { time: new Date(queues.ts).toLocaleTimeString() })} ·{' '}
            <Link href="/admin/queues" style={styles.link}>{t('health.fullQueueBoard')}</Link>
          </p>
        </section>
      )}
    </main>
  );
}

function StatusCard({
  label,
  ok,
  detail,
  operational,
  degraded,
}: {
  label: string;
  ok: boolean;
  detail?: string;
  operational: string;
  degraded: string;
}) {
  return (
    <div style={{ ...styles.statusCard, borderColor: ok ? '#86efac' : '#fecaca', background: ok ? '#f0fdf4' : '#fef2f2' }}>
      <div style={styles.statusDot(ok)} />
      <div>
        <div style={styles.statusLabel}>{label}</div>
        <div style={{ fontSize: 12, color: ok ? '#166534' : '#b91c1c' }}>
          {detail ?? (ok ? operational : degraded)}
        </div>
      </div>
    </div>
  );
}

const styles = {
  page: fullWidthPage,
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13, marginBottom: 4 },
  titleRow: { display: 'flex', alignItems: 'center', gap: 12 },
  title: { margin: 0, fontSize: 22, fontWeight: 600, flex: 1 },
  ts: { margin: '4px 0 0', fontSize: 12, color: 'var(--color-muted)' },
  refreshBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '6px 12px', fontSize: 13, cursor: 'pointer' },
  section: { marginBottom: 28 },
  sectionTitle: { margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: 'var(--color-muted)' },
  statusGrid: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 },
  statusCard: { display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 'var(--radius)', border: '1px solid' },
  statusLabel: { fontSize: 14, fontWeight: 500 },
  table: { width: '100%', borderCollapse: 'collapse' as const, fontSize: 13 },
  th: { textAlign: 'left' as const, padding: '6px 12px', fontWeight: 600, borderBottom: '2px solid var(--color-border)', color: 'var(--color-muted)', fontSize: 12 },
  tr: { borderBottom: '1px solid var(--color-border)' },
  td: { padding: '8px 12px' },
  tdNum: { textAlign: 'right' as const, fontVariantNumeric: 'tabular-nums' },
  error: { color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '10px 14px', marginBottom: 16, fontSize: 13 },
  link: { color: 'var(--color-primary)', textDecoration: 'none', fontSize: 12 },
  statusDot: (ok: boolean) => ({ width: 10, height: 10, borderRadius: '50%', background: ok ? '#22c55e' : '#ef4444', flexShrink: 0 }),
};
