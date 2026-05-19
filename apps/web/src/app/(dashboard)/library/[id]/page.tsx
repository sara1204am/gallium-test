'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  getLibraryItem,
  publishLibraryItem,
  archiveLibraryItem,
  deleteLibraryItem,
  getDownloadUrl,
  logLibraryAccess,
} from '@/lib/api/library';
import { ApiError } from '@/lib/api/client';
import { LibraryUploadDialog } from '@/components/library/LibraryUploadDialog';

const TYPE_ICONS: Record<string, string> = {
  document: '📄',
  link: '🔗',
  video: '🎬',
  image: '🖼️',
  audio: '🎵',
  embed: '📦',
};

const STATUS_STYLE: Record<string, React.CSSProperties> = {
  published: { background: '#dcfce7', color: '#15803d' },
  draft: { background: '#fef9c3', color: '#854d0e' },
  archived: { background: '#f1f5f9', color: '#64748b' },
};

export default function LibraryItemPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const tUpload = useTranslations('library.upload');
  const t = useTranslations('dashboardPages');
  const itemQuery = useQuery({ queryKey: ['library', id], queryFn: () => getLibraryItem(id) });
  const item = itemQuery.data ?? null;
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showReplace, setShowReplace] = useState(false);

  // Log a view once a published item loads.
  useEffect(() => {
    if (item?.status === 'published') void logLibraryAccess(id, 'view');
  }, [item, id]);

  async function act(fn: () => Promise<void>, label: string) {
    if (!confirm(`${label}?`)) return;
    setBusy(true);
    try { await fn(); router.push('/library'); }
    catch (e) { setActionError(e instanceof ApiError ? e.code : (e as Error).message); setBusy(false); }
  }

  async function onDownload() {
    if (!item) return;
    setBusy(true);
    try {
      const { url } = await getDownloadUrl(item.id);
      window.open(url, '_blank');
    } catch (e) {
      setActionError(e instanceof ApiError ? e.code : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const error =
    actionError ??
    (itemQuery.isError
      ? itemQuery.error instanceof ApiError
        ? itemQuery.error.code
        : (itemQuery.error as Error).message
      : null);
  if (error) return <main style={S.page}><p style={S.error}>{error}</p></main>;
  if (!item) return <main style={S.page}><p style={S.muted}>{t('library.loading')}</p></main>;

  const statusStyle = STATUS_STYLE[item.status] ?? STATUS_STYLE.archived;
  const isFile = ['document', 'image', 'audio', 'video'].includes(item.type);

  return (
    <main style={S.page}>
      <p style={S.crumb}>
        <Link href="/library">{t('library.title')}</Link> / {item.name}
      </p>

      <div style={S.card}>
        <div style={S.cardHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 28 }}>{TYPE_ICONS[item.type] ?? '📁'}</span>
            <div>
              <h1 style={S.title}>{item.name}</h1>
              {item.description && <p style={S.desc}>{item.description}</p>}
            </div>
          </div>
          <span style={{ ...statusStyle, padding: '4px 12px', borderRadius: 12, fontSize: 12, fontWeight: 600 }}>
            {item.status}
          </span>
        </div>

        <dl style={S.meta}>
          <dt>{t('library.detail.fieldType')}</dt><dd>{item.type}</dd>
          <dt>{t('library.detail.fieldCategory')}</dt><dd>{item.categoryCt ?? '—'}</dd>
          <dt>{t('library.detail.fieldTags')}</dt><dd>{item.tags.length > 0 ? item.tags.join(', ') : '—'}</dd>
          <dt>{t('library.detail.fieldViews')}</dt><dd>{item.viewCount}</dd>
          <dt>{t('library.detail.fieldDownloads')}</dt><dd>{item.downloadCount}</dd>
          <dt>{t('library.detail.fieldCreated')}</dt><dd>{new Date(item.createdAt).toLocaleString()}</dd>
          {item.expiresAt && <><dt>{t('library.detail.fieldExpires')}</dt><dd>{new Date(item.expiresAt).toLocaleString()}</dd></>}
          {item.scanStatus && <><dt>{t('library.detail.fieldScan')}</dt><dd>{item.scanStatus}</dd></>}
        </dl>

        {item.url && (
          <div style={S.section}>
            <p style={S.label}>URL</p>
            <a href={item.url} target="_blank" rel="noopener noreferrer" style={S.link}>{item.url}</a>
          </div>
        )}

        {item.embedCode && (
          <div style={S.section}>
            <p style={S.label}>Embed code</p>
            <pre style={S.code}>{item.embedCode}</pre>
          </div>
        )}

        <div style={S.actions}>
          {isFile && item.status === 'published' && item.scanStatus !== 'INFECTED' && (
            <button type="button" onClick={onDownload} style={S.primaryBtn} disabled={busy}>
              {t('library.actions.download')}
            </button>
          )}
          {isFile && (
            <button type="button" onClick={() => setShowReplace(true)} style={S.secondaryBtn} disabled={busy}>
              {tUpload('replace.title')}
            </button>
          )}
          {item.status === 'draft' && (
            <button type="button" onClick={() => act(() => publishLibraryItem(item.id), t('library.actions.publishConfirm'))} style={S.primaryBtn} disabled={busy}>
              {t('library.actions.publish')}
            </button>
          )}
          {item.status !== 'archived' && (
            <button type="button" onClick={() => act(() => archiveLibraryItem(item.id), t('library.actions.archiveConfirm'))} style={S.secondaryBtn} disabled={busy}>
              {t('library.actions.archive')}
            </button>
          )}
          <button type="button" onClick={() => act(() => deleteLibraryItem(item.id), t('library.actions.deleteConfirm'))} style={S.dangerBtn} disabled={busy}>
            {t('library.actions.delete')}
          </button>
        </div>
      </div>

      <LibraryUploadDialog
        visible={showReplace}
        onHide={() => setShowReplace(false)}
        replaceItemId={item.id}
        currentFileName={item.fileName ?? undefined}
        onUploaded={() => itemQuery.refetch()}
      />
    </main>
  );
}

const S: Record<string, React.CSSProperties> = {
  page: { maxWidth: 860, margin: '0 auto', padding: '24px 24px 64px' },
  crumb: { margin: '0 0 20px', color: 'var(--color-muted)', fontSize: 13 },
  card: { background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: 28, display: 'flex', flexDirection: 'column', gap: 20 },
  cardHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' },
  title: { margin: 0, fontSize: 20, fontWeight: 600 },
  desc: { margin: '4px 0 0', color: 'var(--color-muted)', fontSize: 14 },
  meta: { display: 'grid', gridTemplateColumns: '120px 1fr', gap: '6px 16px', fontSize: 14, margin: 0 },
  section: { display: 'flex', flexDirection: 'column', gap: 6 },
  label: { margin: 0, fontSize: 12, fontWeight: 600, color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' },
  link: { color: 'var(--color-primary)', fontSize: 14, wordBreak: 'break-all' },
  code: { background: '#f8fafc', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '10px 14px', fontSize: 12, fontFamily: 'monospace', margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all' },
  actions: { display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 8, borderTop: '1px solid var(--color-border)' },
  primaryBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '9px 20px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  secondaryBtn: { background: 'transparent', color: 'var(--color-fg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '9px 20px', fontSize: 14, cursor: 'pointer' },
  dangerBtn: { background: 'transparent', color: 'var(--color-danger)', border: '1px solid #fca5a5', borderRadius: 'var(--radius)', padding: '9px 20px', fontSize: 14, cursor: 'pointer' },
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  error: { color: 'var(--color-danger)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
};
