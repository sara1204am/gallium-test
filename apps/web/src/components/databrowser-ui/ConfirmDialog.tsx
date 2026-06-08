'use client';

import { useEffect, useRef } from 'react';
import { Modal } from './Modal';

// ConfirmDialog — small confirm modal. `danger` tone swaps the header icon and
// makes the confirm button red. The Cancel button is auto-focused on open.
// Labels are passed in (already translated by the caller) — no hardcoded text.
export interface ConfirmDialogProps {
  open: boolean;
  tone?: 'default' | 'danger';
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  tone = 'default',
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) cancelRef.current?.focus();
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      icon={tone === 'danger' ? 'alertTriangle' : 'info'}
      footer={
        <>
          <span className="spacer" />
          <button ref={cancelRef} type="button" className="g-btn g-btn-secondary" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`g-btn ${tone === 'danger' ? 'g-btn-danger' : 'g-btn-primary'}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p style={{ margin: 0, fontSize: 13.5, color: 'var(--g-text-2)', lineHeight: 1.55 }}>{message}</p>
    </Modal>
  );
}
