'use client';

// TELE-003 — /admin/health/sync panel client.
//
// Polls GET /api/admin/health/sync (admin-only) and renders the 24h sync
// telemetry: per-entity counters, top conflicts, dead-op + parent-drop headline
// metrics, and recent connectivity transitions. Reuses the /admin/health chrome
// conventions (fullWidthPage, breadcrumb + refresh button, 30s auto-refresh).
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { fullWidthPage } from '@/components/full-width-page';

interface EntityCounters {
  applied: number;
  conflict: number;
  dead: number;
  dropped: number;
}

interface SyncHealthPanel {
  last24h: Record<string, EntityCounters>;
  topConflicts: Array<{ entityType: string; count: number }>;
  deadOps: number;
  opsDeadDueToParent: number;
  transitions: Array<{ at: string; from: string; to: string }>;
}

const REFRESH_INTERVAL = 30_000;

export function HealthSyncClient() {
  const t = useTranslations('adminPages.healthSync');
  const [data, setData] = useState<SyncHealthPanel | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/admin/health/sync', { credentials: 'include' });
      if (!res.ok) throw new Error('load_failed');
      setData((await res.json()) as SyncHealthPanel);
    } catch {
      setLoadError(t('loadError'));
    } finally {
      setLoading(false);
      setLastRefresh(new Date());
    }
  }, [t]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_INTERVAL);
    return () => clearInterval(timer);
  }, [load]);

  const entities = data ? Object.entries(data.last24h) : [];

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / Admin /{' '}
          <Link href="/admin/health" style={styles.link}>
            {t('backToHealth')}
          </Link>{' '}
          / {t('breadcrumb')}
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{t('title')}</h1>
          <button type="button" onClick={() => void load()} style={styles.refreshBtn} disabled={loading}>
            {loading ? t('refreshing') : t('refresh')}
          </button>
        </div>
        <p style={styles.sub}>{t('subtitle')}</p>
        {lastRefresh && (
          <p style={styles.ts}>{t('lastRefreshed', { time: lastRefresh.toLocaleTimeString() })}</p>
        )}
      </header>

      {loadError && <div style={styles.error}>{loadError}</div>}

      {data && (
        <>
          {/* Headline metrics */}
          <section style={styles.section}>
            <div style={styles.metricGrid}>
              <Metric label={t('deadOps')} value={data.deadOps} danger={data.deadOps > 0} />
              <Metric
                label={t('opsDeadDueToParent')}
                value={data.opsDeadDueToParent}
                danger={data.opsDeadDueToParent > 0}
              />
            </div>
          </section>

          {/* Per-entity counters */}
          <section style={styles.section}>
            <h2 style={styles.sectionTitle}>{t('countersTitle')}</h2>
            {entities.length === 0 ? (
              <p style={styles.muted}>{t('noData')}</p>
            ) : (
              <table style={styles.table}>
                <thead>
                  <tr>
                    {[t('colEntity'), t('colApplied'), t('colConflict'), t('colDead'), t('colDropped')].map(
                      (h) => (
                        <th key={h} style={styles.th}>
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {entities.map(([entity, c]) => (
                    <tr key={entity} style={styles.tr}>
                      <td style={styles.td}>
                        <code style={{ fontSize: 12 }}>{entity}</code>
                      </td>
                      <td style={{ ...styles.td, ...styles.tdNum }}>{c.applied}</td>
                      <td
                        style={{
                          ...styles.td,
                          ...styles.tdNum,
                          color: c.conflict > 0 ? '#d97706' : undefined,
                        }}
                      >
                        {c.conflict}
                      </td>
                      <td
                        style={{ ...styles.td, ...styles.tdNum, color: c.dead > 0 ? '#dc2626' : undefined }}
                      >
                        {c.dead}
                      </td>
                      <td style={{ ...styles.td, ...styles.tdNum }}>{c.dropped}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {/* Top conflicts */}
          {data.topConflicts.length > 0 && (
            <section style={styles.section}>
              <h2 style={styles.sectionTitle}>{t('topConflictsTitle')}</h2>
              <ul style={styles.list}>
                {data.topConflicts.map((c) => (
                  <li key={c.entityType} style={styles.listItem}>
                    <code style={{ fontSize: 12 }}>{c.entityType}</code>
                    <span style={styles.muted}>{t('conflictCount', { count: c.count })}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Connectivity transitions */}
          <section style={styles.section}>
            <h2 style={styles.sectionTitle}>{t('transitionsTitle')}</h2>
            {data.transitions.length === 0 ? (
              <p style={styles.muted}>{t('noTransitions')}</p>
            ) : (
              <ul style={styles.list}>
                {data.transitions.slice(0, 20).map((tr) => (
                  <li key={`${tr.at}-${tr.from}-${tr.to}`} style={styles.listItem}>
                    <span style={styles.muted}>{new Date(tr.at).toLocaleString()}</span>
                    <span>
                      {tr.from} → {tr.to}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function Metric({ label, value, danger }: { label: string; value: number; danger?: boolean }) {
  return (
    <div style={{ ...styles.metric, borderColor: danger ? '#fecaca' : 'var(--color-border)' }}>
      <div style={{ ...styles.metricValue, color: danger ? '#dc2626' : 'var(--color-fg)' }}>{value}</div>
      <div style={styles.metricLabel}>{label}</div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13, marginBottom: 4 },
  titleRow: { display: 'flex', alignItems: 'center', gap: 12 },
  title: { margin: 0, fontSize: 22, fontWeight: 600, flex: 1 },
  sub: { margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' },
  ts: { margin: '4px 0 0', fontSize: 12, color: 'var(--color-muted)' },
  refreshBtn: {
    background: 'transparent',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '6px 12px',
    fontSize: 13,
    cursor: 'pointer',
  },
  section: { marginBottom: 28 },
  sectionTitle: { margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: 'var(--color-muted)' },
  metricGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 },
  metric: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '14px 16px',
  },
  metricValue: { fontSize: 28, fontWeight: 700, fontVariantNumeric: 'tabular-nums' },
  metricLabel: { fontSize: 13, color: 'var(--color-muted)', marginTop: 4 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  th: {
    textAlign: 'left',
    padding: '6px 12px',
    fontWeight: 600,
    borderBottom: '2px solid var(--color-border)',
    color: 'var(--color-muted)',
    fontSize: 12,
  },
  tr: { borderBottom: '1px solid var(--color-border)' },
  td: { padding: '8px 12px' },
  tdNum: { textAlign: 'right', fontVariantNumeric: 'tabular-nums' },
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 },
  listItem: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: 12,
    padding: '6px 0',
    borderBottom: '1px solid var(--color-border)',
    fontSize: 13,
  },
  muted: { color: 'var(--color-muted)', fontSize: 13 },
  error: {
    color: '#b91c1c',
    background: '#fef2f2',
    border: '1px solid #fecaca',
    borderRadius: 'var(--radius)',
    padding: '10px 14px',
    marginBottom: 16,
    fontSize: 13,
  },
  link: { color: 'var(--color-primary)', textDecoration: 'none' },
};
