'use client';

import type { ReactNode } from 'react';
import { AppDialog } from '@/components/ui/AppDialog';
import { Btn, type BtnVariant } from '../ui';

export interface ConfirmDialogProps {
  /** Whether the modal is visible. */
  open: boolean;
  /** Dialog header text (already translated by the caller). */
  title: string;
  /** Body copy — string or custom node (already translated by the caller). */
  body: ReactNode;
  /** Confirm button label (already translated). */
  confirmLabel: string;
  /** Cancel button label (already translated). */
  cancelLabel: string;
  /** Confirm button style — defaults to `danger` for destructive actions. */
  variant?: Extract<BtnVariant, 'danger' | 'primary'>;
  /** Disables buttons + shows nothing extra while an async confirm runs. */
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * Generic, module-consistent confirmation MODAL. Replaces every
 * `window.confirm(...)` in the Translation Manager (P2-8) with the prototype's
 * centered-dialog language. Callers pass already-translated strings so this
 * primitive needs no i18n keys of its own and can be shared across streams.
 *
 * Frozen shared primitive — do not edit per-stream; import and compose.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  variant = 'danger',
  busy = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  return (
    <AppDialog
      header={title}
      visible={open}
      onHide={onClose}
      className="tm-root"
      style={{ width: 440, maxWidth: '95vw' }}
      modal
      dismissableMask={!busy}
      closable={!busy}
      aria-modal="true"
    >
      <div style={{ fontSize: 13, color: 'var(--tm-text-2)', lineHeight: 1.5 }}>{body}</div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
        <Btn variant="ghost" onClick={onClose} disabled={busy}>
          {cancelLabel}
        </Btn>
        <Btn
          variant={variant}
          disabled={busy}
          onClick={() => {
            onConfirm();
          }}
        >
          {confirmLabel}
        </Btn>
      </div>
    </AppDialog>
  );
}
