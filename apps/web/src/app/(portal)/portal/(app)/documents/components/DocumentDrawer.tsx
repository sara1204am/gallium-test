'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { PortalDocument } from '../page';
import { Drawer } from '@/components/portal/ui/Drawer';
import { Button } from '@/components/portal/ui/Button';
import { Icon } from '@/components/portal/ui/Icon';
import { ConfirmDialog } from '@/components/portal/ui/ConfirmDialog';

function formatBytes(bytes: number | null): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function mimeIcon(mime: string | null): string {
  if (!mime) return 'file';
  if (mime === 'application/pdf') return 'fileText';
  if (mime.startsWith('image/')) return 'image';
  return 'file';
}

interface Props {
  doc: PortalDocument;
  catLabel: string;
  deleteLabel: string;
  deleteConfirmLabel: string;
  onClose: () => void;
  onDelete: () => void;
  deleting?: boolean;
}

export function DocumentDrawer({
  doc,
  catLabel,
  deleteLabel,
  deleteConfirmLabel,
  onClose,
  onDelete,
  deleting,
}: Props) {
  const t = useTranslations('portal.documents');
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <>
      <Drawer
        title={doc.name}
        onClose={onClose}
        width={360}
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
            {/* Download button — placeholder until Phase 7 wires MinIO. */}
            <a
              href={`/api/portal/documents/${doc.id}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{ textDecoration: 'none' }}
            >
              <Button variant="secondary" size="sm" icon="download" type="button">
                Download
              </Button>
            </a>
            <Button
              variant="danger-soft"
              size="sm"
              icon="trash"
              loading={deleting}
              onClick={() => setConfirmOpen(true)}
            >
              {deleteLabel}
            </Button>
          </div>
        }
      >
        {/* File type icon */}
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: 'var(--r-lg)',
            background: 'var(--primary-soft)',
            display: 'grid',
            placeItems: 'center',
            color: 'var(--primary)',
            margin: '0 auto 24px',
          }}
        >
          <Icon name={mimeIcon(doc.fileMime)} size={34} />
        </div>

        {/* Metadata rows */}
        <dl style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <MetaRow
            label={t('name')}
            value={doc.name}
          />
          {catLabel && (
            <MetaRow label={t('category')} value={catLabel} />
          )}
          <MetaRow label={t('size')} value={formatBytes(doc.fileSize)} />
          <MetaRow
            label={t('date')}
            value={doc.createdAt ? new Date(doc.createdAt).toLocaleDateString() : '—'}
          />
        </dl>
      </Drawer>

      {confirmOpen && (
        <ConfirmDialog
          title={deleteLabel}
          message={deleteConfirmLabel}
          confirmLabel={deleteLabel}
          onConfirm={() => { setConfirmOpen(false); onDelete(); }}
          onClose={() => setConfirmOpen(false)}
          danger
        />
      )}
    </>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <dt
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--fg-tertiary)',
          textTransform: 'uppercase',
          letterSpacing: 0.5,
        }}
      >
        {label}
      </dt>
      <dd style={{ margin: 0, fontSize: 14, color: 'var(--fg-primary)' }}>{value}</dd>
    </div>
  );
}
