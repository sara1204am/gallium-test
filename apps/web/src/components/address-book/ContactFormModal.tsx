'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { AppDialog } from '@/components/ui/AppDialog';
import { ConfirmDialog } from 'primereact/confirmdialog';

export interface ContactFormModalBodyArgs {
  /** Pass to the form body's `onDirtyChange` — wires the modal dirty-guard. */
  onDirtyChange: (dirty: boolean) => void;
}

interface Props {
  title: string;
  /**
   * Renders the form body. Receives `onDirtyChange` so the body can publish its
   * dirty state upward, enabling the discard-changes guard on close paths.
   */
  children: (args: ContactFormModalBodyArgs) => ReactNode;
}

/**
 * `<ContactFormModal>` — modal shell for the address-book add/edit interceptors.
 *
 * Mirrors the discard-changes guard from `<RouteModal>`: close requests
 * (close button / ESC / scrim click) route through `requestClose`, which only
 * navigates back when the form is clean. When dirty, a PrimeReact
 * `ConfirmDialog` asks the user to confirm before discarding.
 */
export function ContactFormModal({ title, children }: Props) {
  const router = useRouter();
  const t = useTranslations();

  const [isDirty, setIsDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const onDirtyChange = useCallback((dirty: boolean) => {
    setIsDirty(dirty);
  }, []);

  /** Pop the route — the actual "close". */
  const navigateBack = useCallback(() => {
    router.back();
  }, [router]);

  /**
   * Close request from the close button / ESC / scrim. When the hosted form is
   * dirty, intercept and show the discard-changes confirm instead of closing.
   */
  const requestClose = useCallback(() => {
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    navigateBack();
  }, [isDirty, navigateBack]);

  return (
    <>
      <AppDialog
        visible
        onHide={requestClose}
        header={title}
        style={{ width: '640px', maxWidth: '95vw' }}
        modal
        // Scrim click and ESC route through `onHide` → `requestClose`, so the
        // dirty-guard applies to every close path.
        dismissableMask
        closeOnEscape
      >
        {children({ onDirtyChange })}
      </AppDialog>

      {/* Dirty-guard — discard-changes confirm, mirroring `<RouteModal>`. */}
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
                navigateBack();
              }}
            />
          </div>
        }
      />
    </>
  );
}
