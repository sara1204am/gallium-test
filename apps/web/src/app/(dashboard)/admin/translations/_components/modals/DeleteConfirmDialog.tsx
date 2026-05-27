'use client';

import { Dialog } from 'primereact/dialog';
import { Btn } from '../ui';

export interface DeleteConfirmDialogProps {
  open: boolean;
  label: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function DeleteConfirmDialog({ open, label, onConfirm, onClose }: DeleteConfirmDialogProps) {
  return (
    <Dialog
      header="Delete key?"
      visible={open}
      onHide={onClose}
      style={{ width: 420, maxWidth: '95vw' }}
      modal
      dismissableMask
    >
      <p style={{ fontSize: 13, color: 'var(--tm-text-2)', lineHeight: 1.5 }}>
        About to delete <code style={{ fontFamily: 'var(--tm-mono)' }}>{label}</code> and all its values. You can undo within 5 seconds.
      </p>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        <Btn variant="ghost" onClick={onClose}>
          Cancel
        </Btn>
        <Btn
          variant="danger"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          Delete
        </Btn>
      </div>
    </Dialog>
  );
}
