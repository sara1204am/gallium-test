'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { getDownload, type DmsListItem } from '@/lib/api/dms';

interface DmsPreviewDialogProps {
  doc: DmsListItem | null;
  onClose: () => void;
  onDownload?: (doc: DmsListItem) => void;
  onDelete?: (doc: DmsListItem) => void;
}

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
}: DmsPreviewDialogProps) {
  const t = useTranslations('dashboardPages.dms');
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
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
          {!loading && !error && url && supported && isPdf && (
            <iframe
              src={url}
              title={doc.name}
              style={{ width: '100%', height: '80vh', border: 'none', background: '#fff' }}
            />
          )}
          {!loading && !error && url && supported && isImage && (
            // biome-ignore lint/performance/noImgElement: preview uses short-TTL presigned MinIO URL
            <img
              src={url}
              alt={doc.name}
              style={{ maxWidth: '100%', maxHeight: '80vh', objectFit: 'contain' }}
            />
          )}
          {!loading && !error && url && !supported && (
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
    </AppDialog>
  );
}
