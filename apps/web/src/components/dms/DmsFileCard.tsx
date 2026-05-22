'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Checkbox } from 'primereact/checkbox';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { getDownload, type DmsListItem } from '@/lib/api/dms';

interface DmsFileCardProps {
  doc: DmsListItem;
  selected: boolean;
  onToggle: () => void;
  onPreview: () => void;
  onDownload: () => void;
  onDelete: () => void;
}

function formatBytes(n: number | null): string {
  if (n == null) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function iconForMime(mime: string | null): string {
  if (!mime) return 'pi pi-file';
  if (mime === 'application/pdf') return 'pi pi-file-pdf';
  if (mime.startsWith('image/')) return 'pi pi-image';
  if (mime.startsWith('video/')) return 'pi pi-video';
  if (mime.startsWith('audio/')) return 'pi pi-volume-up';
  if (mime.includes('word') || mime === 'application/rtf') return 'pi pi-file-word';
  if (mime.includes('excel') || mime.includes('spreadsheet') || mime === 'text/csv')
    return 'pi pi-file-excel';
  if (mime === 'application/zip') return 'pi pi-box';
  return 'pi pi-file';
}

function scanSeverity(status: string | null): 'success' | 'danger' | 'warning' {
  if (status === 'CLEAN') return 'success';
  if (status === 'INFECTED') return 'danger';
  return 'warning';
}

/**
 * Lazy-loads the presigned URL for image thumbnails so opening `/dms` with N
 * documents doesn't fire N requests up-front — the IntersectionObserver only
 * resolves a URL when the card scrolls into view.
 */
function useThumbnailUrl(doc: DmsListItem) {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const isImage = doc.fileMime?.startsWith('image/') ?? false;
  const isInfected = doc.scanStatus === 'INFECTED';

  useEffect(() => {
    if (!isImage || isInfected) return;
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !cancelled) {
          observer.disconnect();
          getDownload(doc.id)
            .then((info) => {
              if (!cancelled) setUrl(info.url);
            })
            .catch(() => {
              /* swallow — fall back to the file-type icon */
            });
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [doc.id, isImage, isInfected]);

  return { ref, url, isImage };
}

export function DmsFileCard({
  doc,
  selected,
  onToggle,
  onPreview,
  onDownload,
  onDelete,
}: DmsFileCardProps) {
  const t = useTranslations('dashboardPages.dms');
  const { ref, url, isImage } = useThumbnailUrl(doc);
  const scanLabel =
    doc.scanStatus === 'CLEAN'
      ? t('scanClean')
      : doc.scanStatus === 'INFECTED'
        ? t('scanInfected')
        : t('scanPending');

  return (
    <div
      ref={ref}
      className="group relative flex flex-col rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] overflow-hidden transition-shadow hover:shadow-lg"
    >
      {/* Selection checkbox */}
      <div className="absolute top-2 left-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
        <Checkbox
          checked={selected}
          onChange={onToggle}
          onClick={(e) => e.stopPropagation()}
          inputId={`card-sel-${doc.id}`}
        />
      </div>

      {/* Thumbnail */}
      <button
        type="button"
        onClick={onPreview}
        className="relative flex h-40 items-center justify-center bg-[#f3f4f6] dark:bg-[#1f2937] cursor-pointer"
        aria-label={t('preview.unsupported')}
      >
        {isImage && url ? (
          // biome-ignore lint/performance/noImgElement: thumbnail uses short-TTL presigned MinIO URL
          <img
            src={url}
            alt={doc.name}
            className="max-h-full max-w-full object-contain"
            loading="lazy"
          />
        ) : (
          <i
            className={`${iconForMime(doc.fileMime)} text-5xl text-[var(--color-muted)]`}
            aria-hidden="true"
          />
        )}
      </button>

      {/* Body */}
      <div className="flex flex-col gap-2 p-3">
        <button
          type="button"
          onClick={onPreview}
          className="text-left text-sm font-semibold leading-tight truncate hover:underline cursor-pointer"
          title={doc.name}
        >
          {doc.name}
        </button>
        {doc.description && (
          <p className="m-0 text-xs text-[var(--color-muted)] line-clamp-2">{doc.description}</p>
        )}

        <div className="flex flex-wrap gap-1 mt-1">
          <Tag value={formatBytes(doc.fileSize)} severity="info" rounded />
          {doc.category && <Tag value={doc.category} severity="secondary" rounded />}
          <Tag value={scanLabel} severity={scanSeverity(doc.scanStatus)} rounded />
        </div>

        {doc.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1">
            {doc.tags.slice(0, 4).map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 text-[10px] rounded bg-[color-mix(in_srgb,var(--color-primary)_12%,transparent)] text-[var(--color-primary)]"
              >
                #{tag}
              </span>
            ))}
            {doc.tags.length > 4 && (
              <span className="text-[10px] text-[var(--color-muted)]">+{doc.tags.length - 4}</span>
            )}
          </div>
        )}
      </div>

      {/* Hover actions */}
      <div className="flex justify-end gap-1 px-3 pb-3 opacity-0 group-hover:opacity-100 transition-opacity">
        <Button
          icon="pi pi-eye"
          size="small"
          rounded
          text
          onClick={onPreview}
          aria-label={t('actions.download')}
          tooltip={t('preview.unsupported')}
        />
        <Button
          icon="pi pi-download"
          size="small"
          rounded
          text
          onClick={onDownload}
          disabled={doc.scanStatus === 'INFECTED'}
          aria-label={t('actions.download')}
        />
        <Button
          icon="pi pi-trash"
          size="small"
          rounded
          text
          severity="danger"
          onClick={onDelete}
          aria-label={t('actions.delete')}
        />
      </div>
    </div>
  );
}
