'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/EmptyState';
import { DmsFileCard } from '@/components/dms/DmsFileCard';
import { DmsUploadDialog } from '@/components/dms/DmsUploadDialog';
import { useToast } from '@/context/ToastContext';
import { type DmsListItem, deleteDocument, getDownload, listDocuments } from '@/lib/api/dms';

// Documents stored in the DMS for this beneficiary (D4). Reuses the shared
// DmsFileCard + DmsUploadDialog. Files are bound by model='beneficiary'.
export function DocumentsTab({ beneficiaryId }: { beneficiaryId: string }) {
  const t = useTranslations('beneficiaries.docs');
  const toast = useToast();
  const [docs, setDocs] = useState<DmsListItem[] | null>(null);
  const [uploading, setUploading] = useState(false);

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

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3.5">
        <div>
          <h2 className="m-0 text-[17px] font-bold">{t('title')}</h2>
          <p className="m-0 mt-1 text-[13.5px] text-[var(--color-muted)]">{t('countDesc', { count: docs?.length ?? 0 })}</p>
        </div>
        <Button label={t('upload')} icon="pi pi-upload" onClick={() => setUploading(true)} />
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
      ) : (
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
