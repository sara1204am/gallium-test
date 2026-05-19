'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/client';
import { deleteDocument, listDocuments, getDownload, type DmsListItem } from '@/lib/api/dms';
import { Ga10Upload } from '@/components/Ga10Upload/Ga10Upload';

const SCAN_COLORS: Record<string, { bg: string; color: string }> = {
  CLEAN: { bg: '#d1fae5', color: '#065f46' },
  INFECTED: { bg: '#fee2e2', color: '#991b1b' },
  PENDING: { bg: '#fef3c7', color: '#92400e' },
};

export function DmsListClient() {
  const router = useRouter();
  const t = useTranslations('dashboardPages');
  const [items, setItems] = useState<DmsListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('');
  const [showUpload, setShowUpload] = useState(false);

  const resolveError = useCallback((e: unknown): string => {
    if (e instanceof ApiError) {
      if (e.code === 'invalid') return t('dms.errors.invalid');
      if (e.code === 'dms_write_denied') return t('dms.errors.writeDenied');
      if (e.code === 'upload_put_failed') return t('dms.errors.uploadFailed');
      if (e.code === 'upload_not_found') return t('dms.errors.uploadNotFound');
      return `Error: ${e.code} (${e.status}).`;
    }
    return e instanceof Error ? e.message : t('dms.errors.unknown');
  }, [t]);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const r = await listDocuments({ category: filter || undefined, limit: 50 });
      setItems(r.items);
    } catch (e) {
      setError(resolveError(e));
    }
  }, [filter, resolveError]);

  useEffect(() => {
    let cancelled = false;
    setItems(null);
    setError(null);
    listDocuments({ category: filter || undefined, limit: 50 })
      .then((r) => { if (!cancelled) setItems(r.items); })
      .catch((e) => { if (!cancelled) setError(resolveError(e)); });
    return () => { cancelled = true; };
  }, [filter, resolveError]);

  const categories = useMemo(() => {
    if (!items) return [];
    return Array.from(new Set(items.map((i) => i.category).filter(Boolean))) as string[];
  }, [items]);

  async function onDownload(id: string) {
    setDownloading(id);
    try {
      const info = await getDownload(id);
      window.open(info.url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      setError(resolveError(e));
    } finally {
      setDownloading(null);
    }
  }

  async function onDelete(id: string, name: string) {
    if (!window.confirm(t('dms.deleteConfirm', { name }))) return;
    try {
      await deleteDocument(id);
      await refresh();
    } catch (e) {
      setError(resolveError(e));
    }
  }

  function onUploadDone() {
    refresh();
  }

  return (
    <div style={styles.stack}>
      <div style={styles.toolbar}>
        <label style={styles.toolbarLabel}>
          {t('dms.categoryLabel')}
          <select value={filter} onChange={(e) => setFilter(e.target.value)} style={styles.select}>
            <option value="">{t('dms.categoryAll')}</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => setShowUpload((v) => !v)} style={styles.upload}>
          {showUpload ? t('dms.hideUpload') : t('dms.uploadBtn')}
        </button>
      </div>

      {showUpload && (
        <div style={styles.uploadPanel}>
          <Ga10Upload onDone={onUploadDone} />
        </div>
      )}

      {error && <p style={styles.error}>{error}</p>}
      {!items && !error && <p style={styles.muted}>{t('dms.loading')}</p>}
      {items && items.length === 0 && <p style={styles.muted}>{t('dms.empty')}</p>}

      {items && items.length > 0 && (
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>{t('dms.colName')}</th>
              <th style={styles.th}>{t('dms.colCategory')}</th>
              <th style={styles.th}>{t('dms.colSize')}</th>
              <th style={styles.th}>{t('dms.colScan')}</th>
              <th style={styles.th}>{t('dms.colCreated')}</th>
              <th style={styles.th}></th>
            </tr>
          </thead>
          <tbody>
            {items.map((d) => {
              const scanStyle = SCAN_COLORS[d.scanStatus ?? 'PENDING'] ?? { bg: '#fef3c7', color: '#92400e' };
              return (
                <tr
                  key={d.id}
                  style={styles.tr}
                  onClick={() => router.push(`/dms/${d.id}`)}
                >
                  <td style={styles.td}>
                    <div style={{ fontWeight: 500 }}>{d.name}</div>
                    {d.description && <div style={styles.descCell}>{d.description}</div>}
                  </td>
                  <td style={styles.td}>{d.category ?? '—'}</td>
                  <td style={styles.td}>{d.fileSize != null ? formatBytes(d.fileSize) : '—'}</td>
                  <td style={styles.td}>
                    <span style={{ ...styles.badge, background: scanStyle.bg, color: scanStyle.color }}>
                      {d.scanStatus ?? 'PENDING'}
                    </span>
                  </td>
                  <td style={styles.td}>{new Date(d.createdAt).toLocaleString()}</td>
                  <td style={{ ...styles.td, textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => onDownload(d.id)}
                      disabled={downloading === d.id || d.scanStatus === 'INFECTED'}
                      style={styles.btn}
                    >
                      {downloading === d.id ? '…' : t('dms.actions.download')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(d.id, d.name)}
                      style={styles.deleteBtn}
                    >
                      {t('dms.actions.delete')}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

const styles: Record<string, React.CSSProperties> = {
  stack: { display: 'flex', flexDirection: 'column', gap: 16 },
  toolbar: { display: 'flex', gap: 12, alignItems: 'flex-end', justifyContent: 'space-between' },
  toolbarLabel: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: 'var(--color-muted)' },
  select: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '6px 10px', fontSize: 14, minWidth: 200 },
  upload: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  uploadPanel: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '16px 20px', background: 'var(--color-surface, #fafafa)' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
  th: { textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid var(--color-border)', color: 'var(--color-muted)', fontWeight: 500 },
  tr: { borderBottom: '1px solid var(--color-border)', cursor: 'pointer' },
  td: { padding: '10px', verticalAlign: 'top' },
  descCell: { color: 'var(--color-muted)', fontSize: 13, marginTop: 2 },
  badge: { display: 'inline-block', padding: '1px 7px', borderRadius: 8, fontSize: 11, fontWeight: 500 },
  btn: { background: 'transparent', color: 'var(--color-fg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '5px 10px', fontSize: 13, cursor: 'pointer', marginRight: 4 },
  deleteBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '5px 10px', fontSize: 13, cursor: 'pointer', color: 'var(--color-danger, #dc2626)' },
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  error: { color: 'var(--color-danger)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
};
