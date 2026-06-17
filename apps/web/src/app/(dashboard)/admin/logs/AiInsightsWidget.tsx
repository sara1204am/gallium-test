'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { AppDialog } from '@/components/ui/AppDialog';
import { useAiInsight, type AiInsightMetadata } from '@/lib/api/admin-logs';
import { formatDateTime } from '@/lib/format/datetime';

// Subtle entry point for the AI nightly insights: a small button in the tabs
// row (instead of an always-on card that eats vertical space). Clicking it
// opens a dialog with the full insight (summary / anomalies / top modules).
export function AiInsightsButton() {
  const t = useTranslations('adminLogs.insights');
  const { data, isLoading } = useAiInsight();
  const [open, setOpen] = useState(false);

  const insight = data?.insight ?? null;
  const hasInsight = !!insight;

  return (
    <>
      <button type="button" style={styles.trigger} onClick={() => setOpen(true)} disabled={isLoading}>
        <i className="pi pi-sparkles" style={{ fontSize: 13 }} aria-hidden />
        <span>{t('title')}</span>
        {hasInsight ? <span style={styles.dot} aria-hidden /> : null}
      </button>

      <AppDialog
        visible={open}
        onHide={() => setOpen(false)}
        style={{ width: '40rem' }}
        header={<span style={{ fontSize: 16, fontWeight: 600 }}>{t('title')}</span>}
        footer={<Button label={t('close')} severity="secondary" outlined onClick={() => setOpen(false)} />}
      >
        <InsightBody insight={insight} />
      </AppDialog>
    </>
  );
}

function InsightBody({ insight }: { insight: { metadata: unknown; createdAt: string } | null }) {
  const t = useTranslations('adminLogs.insights');
  if (!insight) return <p style={styles.empty}>{t('empty')}</p>;

  const metadata = (insight.metadata ?? null) as AiInsightMetadata | null;
  const summary = metadata?.summary ?? '';
  const anomalies = metadata?.anomalies ?? [];
  const topModules = metadata?.topModules ?? [];
  const dateRange = metadata?.dateRange ?? null;
  const maxCount = topModules.reduce((m, r) => Math.max(m, r.count), 0) || 1;

  return (
    <div>
      <div style={styles.meta}>
        {dateRange ? (
          <span>{t('dateRange')}: {formatDateTime(dateRange.from)} → {formatDateTime(dateRange.to)}</span>
        ) : null}
        <span>{t('generatedAt')}: {formatDateTime(insight.createdAt)}</span>
      </div>

      {summary ? (
        <div style={styles.section}>
          <h3 style={styles.sectionTitle}>{t('summary')}</h3>
          <p style={styles.summary}>{summary}</p>
        </div>
      ) : null}

      {anomalies.length > 0 ? (
        <div style={styles.section}>
          <h3 style={styles.sectionTitle}>{t('anomalies')}</h3>
          <ul style={styles.anomalies}>
            {anomalies.map((a, idx) => (
              <li key={`${a.type}-${idx}`} style={styles.anomalyItem}>
                <code style={styles.anomalyType}>{a.type}</code>
                <span>{a.description}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {topModules.length > 0 ? (
        <div style={styles.section}>
          <h3 style={styles.sectionTitle}>{t('topModules')}</h3>
          <div style={styles.bars}>
            {topModules.map((m) => (
              <div key={m.module} style={styles.barRow}>
                <span style={styles.barLabel}>{m.module}</span>
                <div style={styles.barTrack}>
                  <div style={{ ...styles.barFill, width: `${(m.count / maxCount) * 100}%` }} />
                </div>
                <span style={styles.barCount}>{m.count}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  trigger: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
    marginBottom: 6,
    padding: '5px 10px',
    fontSize: 12.5,
    cursor: 'pointer',
    color: 'var(--color-fg)',
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 999,
  },
  dot: { width: 6, height: 6, borderRadius: '50%', background: 'var(--color-primary)' },
  empty: { margin: 0, fontSize: 13, color: 'var(--color-muted)' },
  meta: { fontSize: 11, color: 'var(--color-muted)', display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 8 },
  section: { marginTop: 12 },
  sectionTitle: { margin: '0 0 6px', fontSize: 12, fontWeight: 600, color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: 0.5 },
  summary: { margin: 0, fontSize: 13, lineHeight: 1.55, whiteSpace: 'pre-wrap' },
  anomalies: { margin: 0, paddingLeft: 16, fontSize: 13 },
  anomalyItem: { marginBottom: 4 },
  anomalyType: { fontFamily: 'monospace', fontSize: 11, background: 'var(--color-border)', padding: '1px 5px', borderRadius: 3, marginRight: 6 },
  bars: { display: 'flex', flexDirection: 'column', gap: 4 },
  barRow: { display: 'grid', gridTemplateColumns: '160px 1fr 50px', gap: 8, alignItems: 'center', fontSize: 12 },
  barLabel: { fontFamily: 'monospace', fontSize: 11, color: 'var(--color-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  barTrack: { background: 'var(--color-border)', height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: '100%', background: 'var(--color-primary)' },
  barCount: { fontSize: 11, color: 'var(--color-muted)', textAlign: 'right' },
};
