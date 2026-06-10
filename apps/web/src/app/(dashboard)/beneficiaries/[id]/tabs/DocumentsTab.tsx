'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/EmptyState';
import { DmsFileCard } from '@/components/dms/DmsFileCard';
import { DmsUploadDialog } from '@/components/dms/DmsUploadDialog';
import { useToast } from '@/context/ToastContext';
import { type DmsListItem, deleteDocument, getDownload, listDocuments } from '@/lib/api/dms';
import { formatBytes } from '@/lib/resource-utils';

function mimeIcon(mime: string | null): string {
  if (!mime) return 'pi pi-file';
  if (mime.startsWith('image/')) return 'pi pi-image';
  if (mime === 'application/pdf') return 'pi pi-file-pdf';
  if (mime.includes('word') || mime.includes('document')) return 'pi pi-file-word';
  if (mime.includes('sheet') || mime.includes('excel') || mime.includes('csv')) return 'pi pi-file-excel';
  if (mime.startsWith('video/')) return 'pi pi-video';
  if (mime.startsWith('audio/')) return 'pi pi-volume-up';
  return 'pi pi-file';
}

function ScanBadge({ status }: { status: string | null }) {
  if (status === 'INFECTED') {
    return <span className="inline-flex h-[21px] items-center gap-1.5 rounded-full bg-red-100 px-2.5 text-xs font-semibold text-red-700"><i className="pi pi-exclamation-circle text-[11px]" />Infected</span>;
  }
  if (status === 'CLEAN') {
    return <span className="inline-flex h-[21px] items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 text-xs font-semibold text-emerald-700"><i className="pi pi-check-circle text-[11px]" />Clean</span>;
  }
  return null;
}

// Documents stored in the DMS for this beneficiary (D4). List + card views.
export function DocumentsTab({ beneficiaryId }: { beneficiaryId: string }) {
  const t = useTranslations('beneficiaries.docs');
  const toast = useToast();
  const [docs, setDocs] = useState<DmsListItem[] | null>(null);
  const [uploading, setUploading] = useState(false);
  const [view, setView] = useState<'list' | 'cards'>('list');

  const load = useCallback(() => {
    listDocuments({ model: 'beneficiary', modelId: beneficiaryId, limit: 100 })
      .then((r) => setDocs(r.items))
      .catch(() => setDocs([]));
  }, [beneficiaryId]);

  useEffect(() => { load(); }, [load]);

  const onDownload = async (id: string) => {
    try {
      const info = await getDownload(id);
      window.open(info.url, '_blank');
    } catch { toast.error(t('downloadFailed')); }
  };

  const onDelete = async (id: string) => {
    try { await deleteDocument(id); setDocs((p) => (p ? p.filter((d) => d.id !== id) : p)); toast.success(t('deleted')); }
    catch { toast.error(t('deleteFailed')); }
  };

  const ViewToggle = (
    <div className="inline-flex rounded-md bg-[var(--color-surface-3,#f1f5f9)] p-0.5">
      <button
        type="button"
        aria-label={t('viewList')}
        title={t('viewList')}
        onClick={() => setView('list')}
        className={`grid h-7 w-8 place-items-center rounded ${view === 'list' ? 'bg-[var(--color-primary)] text-white' : 'text-[var(--color-muted)]'}`}
      >
        <i className="pi pi-bars text-sm" aria-hidden />
      </button>
      <button
        type="button"
        aria-label={t('viewCards')}
        title={t('viewCards')}
        onClick={() => setView('cards')}
        className={`grid h-7 w-8 place-items-center rounded ${view === 'cards' ? 'bg-[var(--color-primary)] text-white' : 'text-[var(--color-muted)]'}`}
      >
        <i className="pi pi-th-large text-sm" aria-hidden />
      </button>
    </div>
  );

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3.5">
        <div>
          <h2 className="m-0 text-[17px] font-bold">{t('title')}</h2>
          <p className="m-0 mt-1 text-[13.5px] text-[var(--color-muted)]">{t('countDesc', { count: docs?.length ?? 0 })}</p>
        </div>
        <div className="flex items-center gap-2.5">
          {docs && docs.length > 0 && ViewToggle}
          <Button label={t('upload')} icon="pi pi-upload" onClick={() => setUploading(true)} />
        </div>
      </div>

      {docs === null ? (
        <p className="text-sm text-[var(--color-muted)]">{t('loading')}</p>
      ) : docs.length === 0 ? (
        <EmptyState
          icon="pi pi-folder-open"
          title={t('emptyTitle')}
          description={t('emptyBody')}
          action={<Button label={t('upload')} icon="pi pi-upload" outlined onClick={() => setUploading(true)} />}
        />
      ) : view === 'cards' ? (
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
          {docs.map((doc) => (
            <DmsFileCard
              key={doc.id}
              doc={doc}
              selected={false}
              onToggle={() => {}}
              onPreview={() => onDownload(doc.id)}
              onDownload={() => onDownload(doc.id)}
              onDelete={() => onDelete(doc.id)}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {docs.map((doc) => (
            <div key={doc.id} className="flex items-center gap-3.5 rounded-lg border border-[var(--color-border)] bg-white px-4 py-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[var(--color-surface-2,#f8fafc)] text-[var(--color-primary)]">
                <i className={`${mimeIcon(doc.fileMime)} text-lg`} aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{doc.name}</div>
                <div className="mt-0.5 truncate text-[12.5px] text-[var(--color-muted)]">
                  {[doc.category, formatBytes(doc.fileSize), doc.createdAt ? doc.createdAt.slice(0, 10) : null].filter(Boolean).join(' · ')}
                  {doc.description ? ` — ${doc.description}` : ''}
                </div>
              </div>
              <ScanBadge status={doc.scanStatus} />
              <div className="flex shrink-0 items-center gap-1">
                <Button text rounded size="small" icon="pi pi-download" title={t('download')} aria-label={t('download')} onClick={() => onDownload(doc.id)} />
                <Button text rounded size="small" severity="danger" icon="pi pi-trash" title={t('delete')} aria-label={t('delete')} onClick={() => onDelete(doc.id)} />
              </div>
            </div>
          ))}
        </div>
      )}

      {uploading && (
        <DmsUploadDialog
          visible={uploading}
          onHide={() => setUploading(false)}
          onUploaded={() => { setUploading(false); load(); toast.success(t('uploaded')); }}
          defaultEntityKind="beneficiary"
          defaultEntityId={beneficiaryId}
          lockEntity
        />
      )}
    </div>
  );
}
