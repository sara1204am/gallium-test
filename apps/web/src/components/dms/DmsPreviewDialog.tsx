'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { getDownload, type DmsListItem } from '@/lib/api/dms';

interface DmsPreviewDialogProps {
  doc: DmsListItem | null;
  onClose: () => void;
}

export function DmsPreviewDialog({ doc, onClose }: DmsPreviewDialogProps) {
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

  return (
    <Dialog
      visible
      header={doc.name}
      onHide={onClose}
      modal
      style={{ width: '90vw', maxWidth: 1100 }}
      contentStyle={{ padding: 0 }}
    >
      {loading && (
        <p style={{ padding: '24px', textAlign: 'center', color: 'var(--color-muted)' }}>
          {t('detail.gettingLink')}
        </p>
      )}
      {error && (
        <p style={{ padding: '24px', textAlign: 'center', color: 'var(--color-danger)' }}>
          {error}
        </p>
      )}
      {!loading && !error && url && supported && isPdf && (
        <iframe
          src={url}
          title={doc.name}
          style={{ width: '100%', height: '80vh', border: 'none' }}
        />
      )}
      {!loading && !error && url && supported && isImage && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            background: '#0b0b0b',
            padding: 16,
            minHeight: '60vh',
          }}
        >
          {/* biome-ignore lint/performance/noImgElement: preview uses short-TTL presigned MinIO URL — next/image would need per-deploy remotePatterns wiring */}
          <img
            src={url}
            alt={doc.name}
            style={{ maxWidth: '100%', maxHeight: '80vh', objectFit: 'contain' }}
          />
        </div>
      )}
      {!loading && !error && url && !supported && (
        <div style={{ padding: 24, textAlign: 'center' }}>
          <p style={{ color: 'var(--color-muted)', marginBottom: 16 }}>
            {t('preview.unsupported')}
          </p>
          <Button
            label={t('preview.download')}
            icon="pi pi-download"
            onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
          />
        </div>
      )}
    </Dialog>
  );
}
