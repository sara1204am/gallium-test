'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getDocument, getDownload, deleteDocument, restoreDocument, type DmsDetail } from '@/lib/api/dms';
import { ApiError } from '@/lib/api/client';

const SCAN_COLORS: Record<string, { bg: string; color: string }> = {
  CLEAN: { bg: '#d1fae5', color: '#065f46' },
  INFECTED: { bg: '#fee2e2', color: '#991b1b' },
  PENDING: { bg: '#fef3c7', color: '#92400e' },
};

export default function DmsDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const t = useTranslations('dashboardPages');
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const { data: doc, isLoading, error } = useQuery<DmsDetail, Error>({
    queryKey: ['dms-document', id],
    queryFn: () => getDocument(id),
  });

  async function onDownload() {
    setDownloading(true);
    setActionError(null);
    try {
      const info = await getDownload(id);
      window.open(info.url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      setActionError(e instanceof ApiError ? `Error ${e.status}: ${e.code}` : t('dms.errors.downloadFailed'));
    } finally {
      setDownloading(false);
    }
  }

  async function onDelete() {
    if (!doc) return;
    if (!window.confirm(t('dms.deleteConfirm', { name: doc.name }))) return;
    setActionError(null);
    try {
      await deleteDocument(id);
      router.push('/dms');
    } catch (e) {
      setActionError(e instanceof ApiError ? `Error ${e.status}: ${e.code}` : t('dms.errors.deleteFailed'));
    }
  }

  async function onRestore() {
    setActionError(null);
    try {
      await restoreDocument(id);
      await queryClient.invalidateQueries({ queryKey: ['dms-document', id] });
    } catch (e) {
      setActionError(e instanceof ApiError ? `Error ${e.status}: ${e.code}` : t('dms.errors.restoreFailed'));
    }
  }

  if (isLoading) return <main style={styles.page}><p style={styles.muted}>{t('dms.loading')}</p></main>;
  if (!doc || error) return (
    <main style={styles.page}>
      <p style={styles.errorBox}>{error ? (error instanceof ApiError ? `Error ${error.status}: ${error.code}` : error.message) : t('dms.detail.notFound')}</p>
      <Link href="/dms" style={styles.back}>{t('dms.detail.backLink')}</Link>
    </main>
  );

  const scanStyle = SCAN_COLORS[doc.scanStatus ?? 'PENDING'] ?? { bg: '#fef3c7', color: '#92400e' };

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/dms">{t('dms.title')}</Link> / {doc.name}
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{doc.name}</h1>
          {doc.softDelete && (
            <span style={{ ...styles.badge, background: '#fee2e2', color: '#991b1b' }}>{t('dms.detail.deletedBadge')}</span>
          )}
        </div>
        {doc.description && <p style={styles.sub}>{doc.description}</p>}
      </header>

      {actionError && <div style={styles.errorBox}>{actionError}</div>}

      <div style={styles.actions}>
        {!doc.softDelete && (
          <>
            <button
              type="button"
              style={styles.primaryBtn}
              onClick={onDownload}
              disabled={downloading || doc.scanStatus === 'INFECTED'}
              title={doc.scanStatus === 'INFECTED' ? t('dms.detail.infectedTitle') : undefined}
            >
              {downloading ? t('dms.detail.gettingLink') : t('dms.actions.download')}
            </button>
            <button type="button" style={styles.dangerBtn} onClick={onDelete}>
              {t('dms.actions.delete')}
            </button>
          </>
        )}
        {doc.softDelete && (
          <button type="button" style={styles.secondaryBtn} onClick={onRestore}>
            {t('dms.actions.restore')}
          </button>
        )}
      </div>

      <div style={styles.meta}>
        <MetaRow label={t('dms.detail.fieldFileName')} value={<code style={styles.code}>{doc.fileName}</code>} />
        <MetaRow label={t('dms.detail.fieldMime')} value={doc.fileMime ?? '—'} />
        <MetaRow label={t('dms.detail.fieldSize')} value={doc.fileSize != null ? formatBytes(doc.fileSize) : '—'} />
        <MetaRow label={t('dms.detail.fieldCategory')} value={doc.category ?? '—'} />
        <MetaRow label={t('dms.detail.fieldEntity')} value={`${doc.model} / ${doc.modelId}`} />
        <MetaRow
          label={t('dms.detail.fieldScan')}
          value={
            <span style={{ ...styles.badge, background: scanStyle.bg, color: scanStyle.color }}>
              {doc.scanStatus ?? 'PENDING'}
            </span>
          }
        />
        <MetaRow label={t('dms.detail.fieldUploadedBy')} value={<code style={styles.code}>{doc.ownerUserId.slice(0, 8)}…</code>} />
        <MetaRow label={t('dms.detail.fieldCreated')} value={new Date(doc.createdAt).toLocaleString()} />
      </div>
    </main>
  );
}

function MetaRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={styles.metaRow}>
      <span style={styles.metaLabel}>{label}</span>
      <span style={styles.metaValue}>{value}</span>
    </div>
  );
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 680, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 20 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  sub: { margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' },
  back: { fontSize: 13, color: 'var(--color-primary)' },
  errorBox: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px', marginBottom: 16 },
  muted: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  actions: { display: 'flex', gap: 8, marginBottom: 24 },
  primaryBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  secondaryBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, cursor: 'pointer' },
  dangerBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, cursor: 'pointer', color: 'var(--color-danger, #dc2626)' },
  meta: { display: 'flex', flexDirection: 'column', gap: 0, border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', overflow: 'hidden' },
  metaRow: { display: 'grid', gridTemplateColumns: '160px 1fr', padding: '10px 14px', borderBottom: '1px solid var(--color-border)', fontSize: 14 },
  metaLabel: { color: 'var(--color-muted)', fontWeight: 500, fontSize: 13 },
  metaValue: { color: 'var(--color-fg)' },
  badge: { display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 12, fontWeight: 500 },
  code: { fontFamily: 'monospace', background: 'var(--color-surface, #f8fafc)', border: '1px solid var(--color-border)', borderRadius: 4, padding: '1px 5px', fontSize: 12 },
};
