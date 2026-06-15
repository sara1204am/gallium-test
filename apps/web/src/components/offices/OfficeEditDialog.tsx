'use client';

// `<OfficeEditDialog>` — controlled (state-driven) edit modal for an office.
//
// Replaces the former route-based `@modal/(.)…/[id]/edit` interceptor (D2:
// literal route removal). Hosts <OfficeForm mode="edit"> in an AppDialog and
// re-implements the dirty-guard discard-confirm (mirrors RouteModal). Opened by
// passing a non-null `officeId`; the host owns that state.

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ConfirmDialog } from 'primereact/confirmdialog';
import { Button } from 'primereact/button';
import { AppDialog } from '@/components/ui/AppDialog';
import { OfficeForm } from '@/components/offices/OfficeForm';

export interface OfficeEditDialogProps {
  /** Office id to edit; `null` keeps the dialog closed. */
  officeId: string | null;
  /** Close without saving (cancel / discard). */
  onClose: () => void;
  /** Called after a successful save. `OfficeForm` already invalidates the
   *  relevant queries, so hosts usually just clear their `officeId` here. */
  onSaved: () => void;
}

export function OfficeEditDialog({ officeId, onClose, onSaved }: OfficeEditDialogProps) {
  const t = useTranslations();
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Reset the dirty flag whenever a different office is opened.
  useEffect(() => {
    setDirty(false);
  }, [officeId]);

  const requestClose = useCallback(() => {
    if (dirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }, [dirty, onClose]);

  return (
    <>
      <AppDialog
        visible={officeId !== null}
        onHide={requestClose}
        header={t('offices.modal.editTitle')}
        dismissableMask
        closeOnEscape
        style={{ width: '900px', maxWidth: '95vw' }}
        aria-modal="true"
        aria-label={t('offices.modal.editTitle')}
        closeIcon="pi pi-times"
      >
        {officeId && (
          <OfficeForm
            mode="edit"
            id={officeId}
            onDone={() => {
              setDirty(false);
              onSaved();
            }}
            onDirtyChange={setDirty}
          />
        )}
      </AppDialog>

      <ConfirmDialog
        visible={confirmDiscard}
        onHide={() => setConfirmDiscard(false)}
        icon="pi pi-exclamation-triangle"
        header={t('modal.discard.title')}
        message={t('modal.discard.message')}
        pt={{ root: { className: 'g-confirm' } }}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              label={t('modal.discard.cancel')}
              severity="secondary"
              onClick={() => setConfirmDiscard(false)}
            />
            <Button
              label={t('modal.discard.confirm')}
              severity="danger"
              onClick={() => {
                setConfirmDiscard(false);
                setDirty(false);
                onClose();
              }}
            />
          </div>
        }
      />
    </>
  );
}
