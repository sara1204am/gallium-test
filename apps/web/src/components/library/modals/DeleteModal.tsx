// DeleteModal — danger confirm dialog for deleting a library resource.
//
// Visibility is driven by the store `deleteTarget`. On confirm we call
// `deleteLibraryItem` (a soft delete server-side), notify the caller via
// `onDeleted` so it can drop the row from the list, and surface an **undo**
// toast. The undo path is best-effort: the backend soft-deletes (archives),
// so undo re-publishes the item via `publishLibraryItem`. If the item was a
// link with no recoverable server row, undo recreates it from the snapshot.
//
// LIMITATION: a true "restore from soft delete" endpoint does not exist; undo
// therefore re-publishes the archived row (works for the common case) and, as
// a fallback for links, re-creates the link item. File items cannot be
// re-uploaded from the undo path — their file bytes are gone once the row is
// hard-deleted. This is documented and acceptable per the redesign brief.
'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from 'primereact/button';
import {
  type LibraryItem,
  createLinkItem,
  deleteLibraryItem,
  publishLibraryItem,
} from '@/lib/api/library';
import { useToast } from '@/context/ToastContext';
import { useLibraryStore } from '@/store/library';
import { formatBytes } from '@/lib/resource-utils';
import { Modal } from '@/components/library/ui/Modal';

export interface DeleteModalProps {
  /** Called after a successful delete so the caller can drop the row. */
  onDeleted: (item: LibraryItem) => void;
}

export function DeleteModal({ onDeleted }: DeleteModalProps) {
  const t = useTranslations('dashboardPages');
  const toast = useToast();
  const deleteTarget = useLibraryStore((s) => s.deleteTarget);
  const setDeleteTarget = useLibraryStore((s) => s.setDeleteTarget);
  const [busy, setBusy] = useState(false);

  const resource = deleteTarget;

  const close = () => setDeleteTarget(null);

  const restore = async (item: LibraryItem) => {
    // Best-effort undo: re-publish the (soft-deleted/archived) row. For links
    // that no longer resolve, recreate the link item from the snapshot.
    try {
      await publishLibraryItem(item.id);
      onDeleted(item); // signal the caller to re-insert the row
      return;
    } catch {
      // fall through to recreate
    }
    if (item.type === 'link' && item.url) {
      try {
        const recreated = await createLinkItem({
          name: item.name,
          description: item.description ?? undefined,
          type: 'link',
          url: item.url,
          categoryCt: item.categoryCt ?? undefined,
          tags: item.tags,
          officeId: item.officeId ?? undefined,
          expiresAt: item.expiresAt ?? undefined,
        });
        onDeleted(recreated);
        return;
      } catch {
        // give up — surface a soft error
      }
    }
    toast.error(t('library.toast.undoFailed'));
  };

  const confirm = async () => {
    if (!resource || busy) return;
    setBusy(true);
    const target = resource;
    try {
      await deleteLibraryItem(target.id);
      onDeleted(target);
      close();
      toast.undo(t('library.toast.deleted', { name: target.name }), {
        actionLabel: t('library.toast.undo'),
        onUndo: () => {
          void restore(target);
        },
      });
    } catch {
      toast.error(t('library.toast.deleteFailed'));
    } finally {
      setBusy(false);
    }
  };

  if (!resource) return null;

  const metaLine = [
    formatBytes(resource.fileSize),
    resource.categoryCt ?? undefined,
    resource.type,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Modal
      visible={Boolean(resource)}
      onHide={close}
      width="420px"
      header={
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--lib-fg)' }}>
            {t('library.delete.title')}
          </span>
          <span style={{ fontSize: 12, color: 'var(--lib-fg-muted)' }}>
            {t('library.delete.subtitle')}
          </span>
        </div>
      }
    >
      <div style={{ padding: '8px 4px 4px', display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            padding: '11px 13px',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 'var(--lib-radius-lg, 10px)',
            marginBottom: 18,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, color: '#b91c1c' }}>{resource.name}</div>
          <div style={{ fontSize: 11.5, color: '#991b1b', marginTop: 2 }}>{metaLine}</div>
        </div>
        <p
          style={{
            margin: '0 0 20px',
            fontSize: 13,
            color: 'var(--lib-fg-muted)',
            lineHeight: 1.65,
          }}
        >
          {t('library.delete.body')}
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <Button label={t('library.actions.cancel')} outlined size="small" onClick={close} disabled={busy} />
          <Button
            label={t('library.actions.delete')}
            icon="pi pi-trash"
            severity="danger"
            outlined
            size="small"
            onClick={confirm}
            disabled={busy}
          />
        </div>
      </div>
    </Modal>
  );
}
