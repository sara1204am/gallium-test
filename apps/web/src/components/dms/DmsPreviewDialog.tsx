'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import {
  getDownload,
  getVersionDownload,
  listVersions,
  type DmsListItem,
  type DmsVersion,
} from '@/lib/api/dms';

interface DmsPreviewDialogProps {
  doc: DmsListItem | null;
  onClose: () => void;
  onDownload?: (doc: DmsListItem) => void;
  onDelete?: (doc: DmsListItem) => void;
  onEdit?: (doc: DmsListItem) => void;
}

type PreviewTab = 'details' | 'history';

function formatBytes(n: number | null): string {
  if (n == null) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function entityHref(model: string, modelId: string): string | null {
  if (model === 'beneficiary') return `/beneficiaries/${modelId}`;
  if (model === 'office') return `/admin/offices/${modelId}`;
  return null;
}

export function DmsPreviewDialog({
  doc,
  onClose,
  onDownload,
  onDelete,
  onEdit,
}: DmsPreviewDialogProps) {
  const t = useTranslations('dashboardPages.dms');
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The inline <iframe>/<img> can still fail to render even with a valid URL
  // (expired presign, network/CSP block). Track that so the pane falls back to
  // the download affordance instead of showing a blank black rectangle.
  const [previewBroken, setPreviewBroken] = useState(false);
  const [tab, setTab] = useState<PreviewTab>('details');

  // ── Version history (loaded lazily when the History tab is opened) ──
  const [versions, setVersions] = useState<DmsVersion[] | null>(null);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);

  useEffect(() => {
    // Reset to the Details tab + clear cached history each time the target changes.
    setTab('details');
    setVersions(null);
    setVersionsError(null);
    setPreviewBroken(false);
    if (!doc) {
      setUrl(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setUrl(null);
    getDownload(doc.id)
      .then((info) => {
        if (!cancelled) setUrl(info.url);
      })
      .catch(() => {
        if (!cancelled) setError(t('errors.downloadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [doc, t]);

  useEffect(() => {
    if (!doc || tab !== 'history' || versions !== null) return;
    let cancelled = false;
    setVersionsLoading(true);
    setVersionsError(null);
    listVersions(doc.id)
      .then((r) => {
        if (!cancelled) setVersions(r.items);
      })
      .catch(() => {
        if (!cancelled) setVersionsError(t('errors.loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setVersionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [doc, tab, versions, t]);

  async function onDownloadVersion(v: DmsVersion) {
    if (!doc) return;
    try {
      const info = await getVersionDownload(doc.id, v.id);
      window.open(info.url, '_blank', 'noopener,noreferrer');
    } catch {
      setVersionsError(t('errors.downloadFailed'));
    }
  }

  if (!doc) return null;

  const mime = doc.fileMime ?? '';
  const isPdf = mime === 'application/pdf';
  const isImage = mime.startsWith('image/');
  const supported = isPdf || isImage;
  const scanLabel =
    doc.scanStatus === 'CLEAN'
      ? t('scanClean')
      : doc.scanStatus === 'INFECTED'
        ? t('scanInfected')
        : t('scanPending');
  const scanSeverity =
    doc.scanStatus === 'CLEAN' ? 'success' : doc.scanStatus === 'INFECTED' ? 'danger' : 'warning';
  const linkedEntity =
    doc.model && doc.model !== 'user' ? entityHref(doc.model, doc.modelId) : null;

  return (
    <AppDialog
      visible
      header={doc.name}
      onHide={onClose}
      modal
      style={{ width: '94vw', maxWidth: 1400 }}
      contentStyle={{ padding: 0 }}
    >
      {/* ── Tab bar ──────────────────────────────────────────────────────── */}
      <div className="flex gap-1 border-b border-[var(--color-border)] px-4 pt-3">
        {(['details', 'history'] as const).map((tk) => (
          <button
            key={tk}
            type="button"
            onClick={() => setTab(tk)}
            className={[
              'px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
              tab === tk
                ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
                : 'border-transparent text-[var(--color-muted)] hover:text-[var(--color-fg)]',
            ].join(' ')}
          >
            {t(`preview.tabs.${tk}`)}
          </button>
        ))}
      </div>

      {tab === 'history' ? (
        <div className="p-5" style={{ minHeight: 'min(80vh, 600px)' }}>
          {versionsLoading && (
            <p className="text-sm text-[var(--color-muted)] py-8">{t('detail.gettingLink')}</p>
          )}
          {versionsError && (
            <p className="text-sm text-[var(--color-danger)] py-8">{versionsError}</p>
          )}
          {!versionsLoading && !versionsError && versions && versions.length === 0 && (
            <p className="text-sm text-[var(--color-muted)] py-8">{t('history.empty')}</p>
          )}
          {!versionsLoading && !versionsError && versions && versions.length > 0 && (
            <ul className="m-0 list-none p-0 flex flex-col gap-2">
              {versions.map((v) => (
                <li
                  key={v.id}
                  className="flex items-center gap-3 rounded border border-[var(--color-border)] px-3 py-2"
                >
                  <span className="font-semibold text-sm w-16 shrink-0">
                    {t('history.version', { n: v.version })}
                  </span>
                  {v.isCurrent && <Tag value={t('history.current')} severity="success" rounded />}
                  <span className="text-sm break-all flex-1 min-w-0">{v.fileName}</span>
                  <span className="text-xs text-[var(--color-muted)] shrink-0">
                    {formatBytes(v.fileSize)}
                  </span>
                  <span className="text-xs text-[var(--color-muted)] shrink-0 hidden sm:inline">
                    {new Date(v.createdAt).toLocaleString()}
                  </span>
                  <Button
                    icon="pi pi-download"
                    text
                    rounded
                    size="small"
                    aria-label={t('history.download')}
                    title={t('history.download')}
                    onClick={() => onDownloadVersion(v)}
                    disabled={v.scanStatus === 'INFECTED' || v.scanStatus === 'PENDING'}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
      <div className="flex flex-col md:flex-row" style={{ minHeight: 'min(80vh, 600px)' }}>
        {/* ── Sidebar: metadata ──────────────────────────────────────────── */}
        <aside className="w-full md:w-80 shrink-0 border-r border-[var(--color-border)] p-5 flex flex-col gap-4 overflow-y-auto">
          {doc.description && (
            <p className="m-0 text-sm text-[var(--color-fg)]">{doc.description}</p>
          )}

          <Tag value={scanLabel} severity={scanSeverity} rounded />

          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
            <dt className="text-[var(--color-muted)]">{t('preview.metadata.fileName')}</dt>
            <dd className="m-0 break-all">{doc.fileName}</dd>

            <dt className="text-[var(--color-muted)]">{t('preview.metadata.size')}</dt>
            <dd className="m-0">{formatBytes(doc.fileSize)}</dd>

            <dt className="text-[var(--color-muted)]">{t('preview.metadata.mime')}</dt>
            <dd className="m-0 font-mono text-xs">{doc.fileMime ?? '—'}</dd>

            <dt className="text-[var(--color-muted)]">{t('preview.metadata.category')}</dt>
            <dd className="m-0">{doc.category ?? '—'}</dd>

            <dt className="text-[var(--color-muted)]">{t('preview.metadata.entity')}</dt>
            <dd className="m-0">
              {linkedEntity ? (
                <Link href={linkedEntity} className="text-[var(--color-primary)] hover:underline">
                  {doc.model} · {doc.modelId.slice(0, 8)}
                </Link>
              ) : (
                '—'
              )}
            </dd>

            <dt className="text-[var(--color-muted)]">{t('preview.metadata.created')}</dt>
            <dd className="m-0">{new Date(doc.createdAt).toLocaleString()}</dd>
          </dl>

          {doc.tags.length > 0 && (
            <div>
              <p className="m-0 text-xs uppercase tracking-wide text-[var(--color-muted)] mb-1">
                {t('preview.metadata.tags')}
              </p>
              <div className="flex flex-wrap gap-1">
                {doc.tags.map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 text-xs rounded bg-[color-mix(in_srgb,var(--color-primary)_12%,transparent)] text-[var(--color-primary)]"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="mt-auto flex flex-col gap-2 pt-3 border-t border-[var(--color-border)]">
            {onEdit && (
              <Button
                icon="pi pi-pencil"
                label={t('actions.edit')}
                outlined
                onClick={() => onEdit(doc)}
                size="small"
              />
            )}
            <Button
              icon="pi pi-download"
              label={t('actions.download')}
              onClick={() => onDownload?.(doc)}
              disabled={doc.scanStatus === 'INFECTED'}
              size="small"
            />
            {onDelete && (
              <Button
                icon="pi pi-trash"
                label={t('actions.delete')}
                severity="danger"
                outlined
                onClick={() => {
                  onDelete(doc);
                  onClose();
                }}
                size="small"
              />
            )}
          </div>
        </aside>

        {/* ── Preview area ──────────────────────────────────────────────── */}
        <div className="flex-1 min-w-0 flex items-center justify-center bg-[#0b0b0b]">
          {loading && (
            <p className="text-sm text-[var(--color-muted)] px-6 py-12">
              {t('detail.gettingLink')}
            </p>
          )}
          {error && (
            <p className="text-sm text-[var(--color-danger)] px-6 py-12">{error}</p>
          )}
          {!loading && !error && url && supported && !previewBroken && isPdf && (
            <iframe
              src={url}
              title={doc.name}
              onError={() => setPreviewBroken(true)}
              style={{ width: '100%', height: '80vh', border: 'none', background: '#fff' }}
            />
          )}
          {!loading && !error && url && supported && !previewBroken && isImage && (
            // biome-ignore lint/performance/noImgElement: preview uses short-TTL presigned MinIO URL
            <img
              src={url}
              alt={doc.name}
              onError={() => setPreviewBroken(true)}
              style={{ maxWidth: '100%', maxHeight: '80vh', objectFit: 'contain' }}
            />
          )}
          {!loading && !error && url && (!supported || previewBroken) && (
            <div className="flex flex-col items-center gap-4 p-12 text-center">
              <i className="pi pi-file text-6xl text-white/40" aria-hidden="true" />
              <p className="text-white/70">{t('preview.unsupported')}</p>
              <Button
                label={t('preview.download')}
                icon="pi pi-download"
                onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
              />
            </div>
          )}
        </div>
      </div>
      )}
    </AppDialog>
  );
}
