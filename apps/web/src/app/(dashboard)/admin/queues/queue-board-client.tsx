'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

interface QueueStat {
  name: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: number;
}

interface QueueData {
  queues: QueueStat[];
  ts: string;
}

const STATUS_COLS_KEYS: { key: keyof Omit<QueueStat, 'name'>; labelKey: string; color: string }[] = [
  { key: 'active', labelKey: 'queues.status.active', color: '#2563eb' },
  { key: 'waiting', labelKey: 'queues.status.waiting', color: '#d97706' },
  { key: 'delayed', labelKey: 'queues.status.delayed', color: '#7c3aed' },
  { key: 'paused', labelKey: 'queues.status.paused', color: '#64748b' },
  { key: 'completed', labelKey: 'queues.status.completed', color: '#059669' },
  { key: 'failed', labelKey: 'queues.status.failed', color: '#dc2626' },
];

const REFRESH_INTERVAL = 10_000;

export function QueueBoardClient() {
  const t = useTranslations('adminPages');
  const STATUS_COLS = STATUS_COLS_KEYS.map((c) => ({ ...c, label: t(c.labelKey as Parameters<typeof t>[0]) }));
  const [data, setData] = useState<QueueData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [countdown, setCountdown] = useState(REFRESH_INTERVAL / 1000);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/admin/queues', { credentials: 'include' });
      if (res.status === 403) { setError(t('queues.accessDenied')); return; }
      if (!res.ok) { setError(t('queues.requestFailed', { status: res.status })); return; }
      const json = await res.json() as QueueData;
      setData(json);
    } catch {
      setError(t('queues.couldNotReach'));
    } finally {
      setLoading(false);
      setCountdown(REFRESH_INTERVAL / 1000);
    }
  }, []);

  useEffect(() => {
    load();
    timerRef.current = setInterval(load, REFRESH_INTERVAL);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [load]);

  useEffect(() => {
    const tick = setInterval(() => setCountdown((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(tick);
  }, []);

  if (loading) return <p style={styles.muted}>{t('queues.loading')}</p>;
  if (error) return <p style={styles.error}>{error}</p>;
  if (!data) return null;

  const totalFailed = data.queues.reduce((s, q) => s + q.failed, 0);
  const totalActive = data.queues.reduce((s, q) => s + q.active, 0);

  return (
    <div style={styles.wrap}>
      <div style={styles.summary}>
        <Chip label={t('queues.status.active')} value={totalActive} color="#2563eb" />
        <Chip label={t('queues.status.failed')} value={totalFailed} color={totalFailed > 0 ? '#dc2626' : '#059669'} />
        <span style={styles.ts}>
          {t('queues.updated', { time: new Date(data.ts).toLocaleTimeString() })} · {t('queues.refreshIn', { seconds: countdown })}
          <button type="button" style={styles.refreshBtn} onClick={load}>{t('queues.refreshNow')}</button>
        </span>
      </div>

      <table style={styles.table}>
        <thead>
          <tr>
            <th style={styles.th}>{t('queues.tableHeaders.queue')}</th>
            {STATUS_COLS.map((c) => (
              <th key={c.key} style={{ ...styles.th, color: c.color }}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.queues.map((q) => (
            <tr key={q.name} style={styles.tr}>
              <td style={styles.tdName}>
                <code style={styles.queueName}>{q.name}</code>
                {q.active > 0 && <span style={styles.activeDot} title={t('queues.processing')} />}
              </td>
              {STATUS_COLS.map((c) => {
                const val = q[c.key];
                return (
                  <td key={c.key} style={{ ...styles.tdNum, color: val > 0 ? c.color : 'var(--color-muted)' }}>
                    {val}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Chip({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div style={{ ...styles.chip, borderColor: color }}>
      <span style={{ ...styles.chipVal, color }}>{value}</span>
      <span style={styles.chipLabel}>{label}</span>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 16 },
  summary: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  chip: { display: 'flex', flexDirection: 'column', alignItems: 'center', border: '1px solid', borderRadius: 8, padding: '6px 14px', minWidth: 64 },
  chipVal: { fontSize: 22, fontWeight: 700, lineHeight: 1.1 },
  chipLabel: { fontSize: 11, color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' },
  ts: { marginLeft: 'auto', fontSize: 12, color: 'var(--color-muted)', display: 'flex', alignItems: 'center', gap: 8 },
  refreshBtn: { background: 'none', border: '1px solid var(--color-border)', borderRadius: 4, padding: '2px 7px', fontSize: 12, cursor: 'pointer', color: 'var(--color-muted)' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
  th: { textAlign: 'right', padding: '7px 12px', borderBottom: '2px solid var(--color-border)', fontWeight: 600, fontSize: 12 },
  tr: { borderBottom: '1px solid var(--color-border)' },
  tdName: { padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8 },
  tdNum: { padding: '10px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 500 },
  queueName: { fontFamily: 'monospace', background: 'var(--color-surface, #f8fafc)', border: '1px solid var(--color-border)', borderRadius: 4, padding: '1px 6px', fontSize: 12 },
  activeDot: { width: 8, height: 8, borderRadius: '50%', background: '#2563eb', display: 'inline-block', animation: 'pulse 1.5s infinite' },
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  error: { color: '#dc2626', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, padding: '10px 14px' },
};
