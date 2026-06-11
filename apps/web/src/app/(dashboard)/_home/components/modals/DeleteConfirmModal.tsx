'use client';

// Dashboard Builder — generic delete/confirm dialog.
// Faithful port of the prototype `DeleteConfirmModal` (danger-tone head, body
// message, Cancel + danger confirm). Also exposes the "default dashboard can't
// be deleted" variant via a non-deletable, info-only mode.

import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Modal } from '../Modal';

export interface DeleteConfirmModalProps {
  visible: boolean;
  onHide: () => void;
  /** Dialog title — falls back to a localized "Delete". */
  title?: string;
  /** Body message (already localized by the caller). */
  message: string;
  /** Confirm button label — falls back to a localized "Delete". */
  confirmLabel?: string;
  onConfirm: () => void;
  /**
   * When true the dialog is purely informational (e.g. the default dashboard
   * can't be deleted): no confirm action, a single dismiss button.
   */
  blocked?: boolean;
}

export function DeleteConfirmModal({
  visible,
  onHide,
  title,
  message,
  confirmLabel,
  onConfirm,
  blocked = false,
}: DeleteConfirmModalProps) {
  const t = useTranslations('dashboardPages.builder');

  return (
    <Modal visible={visible} onHide={onHide} width={440}>
      <div className="modal__head">
        <div
          className="pi lead pi-exclamation-triangle"
          style={{ background: 'var(--g-red-bg)', color: 'var(--g-red)' }}
        />
        <div>
          <div className="modal__title">{title ?? t('delete.title')}</div>
        </div>
        <Button
          icon="pi pi-times"
          text
          rounded
          severity="secondary"
          className="modal__close"
          onClick={onHide}
        />
      </div>
      <div className="modal__body">
        <p style={{ margin: 0, color: 'var(--g-text)', fontSize: 14 }}>{message}</p>
      </div>
      <div className="modal__foot">
        {blocked ? (
          <Button label={t('delete.gotIt')} icon="pi pi-check" onClick={onHide} />
        ) : (
          <>
            <Button
              label={t('common.cancel')}
              text
              severity="secondary"
              onClick={onHide}
            />
            <Button
              label={confirmLabel ?? t('delete.confirm')}
              icon="pi pi-trash"
              severity="danger"
              onClick={onConfirm}
            />
          </>
        )}
      </div>
    </Modal>
  );
}
