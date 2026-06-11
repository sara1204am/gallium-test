// ConfirmDialog — a small confirm built on Modal (spec §3.4). `danger` swaps
// the confirm button to the red variant. All button labels are props so the
// caller localizes them.
'use client';

import { Button } from './Button';
import { Modal } from './Modal';

export interface ConfirmDialogProps {
  title: React.ReactNode;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      width={440}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p style={{ margin: 0, color: 'var(--fg-secondary)', lineHeight: 1.6 }}>{message}</p>
    </Modal>
  );
}
