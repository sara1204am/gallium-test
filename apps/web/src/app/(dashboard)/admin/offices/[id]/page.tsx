// Office detail page — read-only (SD-1: detail vs edit split).
//
// Editing now lives at `offices/[id]/edit` (modal-intercepted; this page links
// to it). This page shows the office detail + history read-only.
'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { getOffice, type OfficeRow } from '@/lib/api/office';
import { ApiError } from '@/lib/api/client';
import { trackRecentItem } from '@/hooks/useRecentItems';

interface EntityAuditEntry {
  id: string; operation: string; userId: string | null; createdAt: string;
}

export default function OfficeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations('dashboardPages');

  const [row, setRow] = useState<OfficeRow | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [history, setHistory] = useState<EntityAuditEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadHistory = useCallback(() => {
    setHistoryLoading(true);
    fetch(`/api/admin/offices/${id}/history?limit=20`, { credentials: 'include' })
      .then((r) => r.json() as Promise<{ rows: EntityAuditEntry[] }>)
      .then((d) => setHistory(d.rows ?? []))
      .catch(() => {})
      .finally(() => setHistoryLoading(false));
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    getOffice(id)
      .then((r) => {
        if (cancelled) return;
        setRow(r);
        trackRecentItem({ href: `/admin/offices/${id}`, label: r.name ?? r.code, module: 'office' });
      })
      .catch((e) => {
        if (!cancelled) {
          if (e instanceof ApiError) {
            if (e.status === 404) setLoadError(t('offices.detail.errorNotFound'));
            else if (e.status === 403) setLoadError(t('offices.detail.errorForbidden'));
            else setLoadError(t('offices.errors.generic'));
          } else {
            setLoadError(e instanceof Error ? e.message : t('offices.errors.unknown'));
          }
        }
      });
    return () => { cancelled = true; };
  }, [id, t]);

  if (loadError) {
    return (
      <main style={styles.page}>
        <div style={styles.error}>{loadError}</div>
        <Link href="/admin/offices" style={styles.back}>{t('offices.detail.backLink')}</Link>
      </main>
    );
  }
  if (!row) return <main style={styles.page}><p style={styles.muted}>{t('offices.detail.loading')}</p></main>;

  const displayName = row.name ?? row.code;

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> /{' '}
          <Link href="/admin/offices">{t('offices.title')}</Link> / {displayName}
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{displayName}</h1>
          <span style={{
            display: 'inline-block',
            padding: '3px 10px',
            borderRadius: 12,
            fontSize: 13,
            fontWeight: 500,
            background: row.status !== false ? '#dcfce7' : '#f3f4f6',
            color: row.status !== false ? '#166534' : '#6b7280',
          }}>
            {row.status !== false ? t('offices.statusActive') : t('offices.statusInactive')}
          </span>
          <div style={{ flex: 1 }} />
          <Link href={`/admin/offices/${id}/edit`} style={styles.editLink}>{t('offices.detail.editLink')}</Link>
        </div>
        {row.officeDependencyId && (
          <p style={styles.sub}>{t('offices.detail.parentLabel')}: {row.officeDependencyId}</p>
        )}
      </header>

      <section style={styles.detailSection}>
        <dl style={styles.detailGrid}>
          <DetailRow label={t('offices.detail.fieldCode')} value={row.code} />
          <DetailRow label={t('offices.detail.fieldName')} value={row.name} />
          <DetailRow label={t('offices.detail.fieldTypeId')} value={row.typeId} />
          <DetailRow label={t('offices.detail.fieldIcon')} value={row.icon} />
          <DetailRow label={t('offices.detail.fieldCountry')} value={row.countryCt} />
          <DetailRow label={t('offices.detail.fieldRegion')} value={row.regionCt} />
          <DetailRow label={t('offices.detail.fieldCity')} value={row.cityCt} />
          <DetailRow label={t('offices.detail.fieldGps')} value={row.gpsCoordinates} />
          <DetailRow label={t('offices.detail.fieldPhone')} value={row.phone} />
          {/* TODO(phase4): replace with HoursEditor display */}
          <DetailRow label={t('offices.detail.fieldHours')} value={row.hours ? JSON.stringify(row.hours) : null} />
          <DetailRow label={t('offices.detail.fieldAddress')} value={row.address} wide />
          <DetailRow label={t('offices.detail.fieldNotes')} value={row.notes} wide />
        </dl>
      </section>

      <section style={styles.historySection}>
        <div style={styles.aiHeader}>
          <h2 style={styles.sectionTitle}>{t('offices.detail.historyTitle')}</h2>
          <button type="button" style={styles.loadBtn} onClick={loadHistory} disabled={historyLoading}>
            {historyLoading ? t('offices.detail.historyLoading') : history.length === 0 ? t('offices.detail.historyLoad') : t('offices.detail.historyRefresh')}
          </button>
        </div>
        {history.length > 0 && (
          <ol style={styles.historyList}>
            {history.map((entry) => (
              <li key={entry.id} style={styles.historyItem}>
                <span style={{
                  ...styles.historyOp,
                  ...(entry.operation === 'delete' ? { background: '#fef2f2', color: '#b91c1c' }
                    : entry.operation === 'create' ? { background: '#dcfce7', color: '#166534' }
                    : {}),
                }}>
                  {entry.operation}
                </span>
                <span style={styles.historyMeta}>
                  {entry.userId ? <code style={{ fontSize: 11 }}>{entry.userId.slice(0, 8)}…</code> : <em>system</em>}
                  {' · '}
                  {new Date(entry.createdAt).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}

function DetailRow({ label, value, wide }: { label: string; value: string | null | undefined; wide?: boolean }) {
  return (
    <div style={{ ...styles.detailItem, ...(wide ? { gridColumn: '1 / -1' } : {}) }}>
      <dt style={styles.detailLabel}>{label}</dt>
      <dd style={styles.detailValue}>{value || <span style={styles.muted}>—</span>}</dd>
    </div>
  );
}

// formatError removed — errors are resolved with t() directly in the useEffect catch block.

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 720, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  sub: { margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' },
  editLink: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', borderRadius: 'var(--radius)', padding: '7px 14px', fontSize: 14, fontWeight: 500, textDecoration: 'none' },
  detailSection: { marginBottom: 8 },
  detailGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, margin: 0 },
  detailItem: { display: 'flex', flexDirection: 'column', gap: 2 },
  detailLabel: { fontSize: 12, color: 'var(--color-muted)' },
  detailValue: { margin: 0, fontSize: 14, whiteSpace: 'pre-wrap' },
  error: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  back: { color: 'var(--color-primary)', textDecoration: 'none', fontSize: 14 },
  historySection: { paddingTop: 16, borderTop: '1px solid var(--color-border)', marginTop: 24 },
  aiHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  sectionTitle: { margin: 0, fontSize: 14, fontWeight: 600 },
  loadBtn: { fontSize: 12, padding: '4px 10px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', background: 'transparent', cursor: 'pointer' },
  historyList: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 },
  historyItem: { display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 },
  historyOp: { display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 600, background: '#f3f4f6', color: '#374151', minWidth: 64, textAlign: 'center' },
  historyMeta: { color: 'var(--color-muted)' },
};
