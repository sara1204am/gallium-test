'use client';

import { useTranslations } from 'next-intl';
import { useAiInsight, type AiInsightMetadata } from '@/lib/api/admin-logs';
import { formatDateTime } from '@/lib/format/datetime';

export function AiInsightsWidget() {
  const t = useTranslations('adminLogs.insights');
  const { data, isLoading } = useAiInsight();

  if (isLoading) return null;

  const insight = data?.insight ?? null;
  if (!insight) {
    return (
      <div style={styles.card}>
        <h2 style={styles.title}>{t('title')}</h2>
        <p style={styles.empty}>{t('empty')}</p>
      </div>
    );
  }

  const metadata = (insight.metadata ?? null) as AiInsightMetadata | null;
  const summary = metadata?.summary ?? '';
  const anomalies = metadata?.anomalies ?? [];
  const topModules = metadata?.topModules ?? [];
  const dateRange = metadata?.dateRange ?? null;
  const maxCount = topModules.reduce((m, r) => Math.max(m, r.count), 0) || 1;

  return (
    <div style={styles.card}>
      <div style={styles.headerRow}>
        <h2 style={styles.title}>{t('title')}</h2>
        <div style={styles.meta}>
          {dateRange ? (
            <span>
              {t('dateRange')}: {formatDateTime(dateRange.from)} → {formatDateTime(dateRange.to)}
            </span>
          ) : null}
          <span>
            {t('generatedAt')}: {formatDateTime(insight.createdAt)}
          </span>
        </div>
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
  card: {
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 8,
    padding: 16,
    marginBottom: 20,
  },
  headerRow: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  title: { margin: 0, fontSize: 16, fontWeight: 600 },
  meta: { fontSize: 11, color: 'var(--color-muted)', display: 'flex', gap: 12, flexWrap: 'wrap' },
  empty: { margin: '8px 0 0', fontSize: 13, color: 'var(--color-muted)' },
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
