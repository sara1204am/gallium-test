'use client';

// Local, state-driven modal primitives for the alerts module. The wrapper
// `<Modal>` is a thin shim over `AppDialog` that preserves the legacy API
// (`open`/`onClose`/`size`/`dirty`/`onDirtyClose`) and the dirty-guard semantics
// for the create/edit forms. The `<ConfirmDialog>` keeps its bespoke markup
// (alert-tone icon, body, footer) but renders inside `AppDialog` so it inherits
// the drag/resize/skin behaviour.

import { type ReactNode } from 'react';
import { AppDialog } from '@/components/ui/AppDialog';
import { Icon } from '@/components/alerts/Icon';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  size?: 'lg';
  closeOnOverlay?: boolean;
  /** When true, overlay-click / ESC route through `onDirtyClose` instead of `onClose`. */
  dirty?: boolean;
  onDirtyClose?: () => void;
}

export function Modal({ open, onClose, children, size, closeOnOverlay = true, dirty, onDirtyClose }: ModalProps) {
  function requestClose() {
    if (dirty && onDirtyClose) onDirtyClose();
    else onClose();
  }
  return (
    <AppDialog
      visible={open}
      onHide={requestClose}
      dismissableMask={closeOnOverlay}
      closeOnEscape={!dirty}
      style={size === 'lg' ? { width: 'min(760px, 95vw)' } : undefined}
    >
      {children}
    </AppDialog>
  );
}

export type ConfirmTone = 'danger' | 'primary';

export interface ConfirmState {
  title: string;
  message: ReactNode;
  tone: ConfirmTone;
  confirmLabel: string;
  icon: string;
  onConfirm: () => void;
}

export interface ConfirmDialogProps {
  confirm: ConfirmState | null;
  busy?: boolean;
  cancelLabel: string;
  onCancel: () => void;
}

export function ConfirmDialog({ confirm, busy, cancelLabel, onCancel }: ConfirmDialogProps) {
  if (!confirm) return null;
  return (
    <AppDialog
      visible
      onHide={busy ? () => undefined : onCancel}
      dismissableMask={!busy}
      closeOnEscape={!busy}
      style={{ width: 'min(460px, 95vw)' }}
      header={
        <span className="flex items-center gap-2">
          <span className={`g-confirm-icon ${confirm.tone}`}>
            <Icon name={confirm.icon} size={21} />
          </span>
          <span style={{ fontSize: 16, fontWeight: 700 }}>{confirm.title}</span>
        </span>
      }
      pt={{ root: { className: 'g-confirm' } }}
    >
      <div style={{ fontSize: 13.5, color: 'var(--g-muted)', marginBottom: 16, lineHeight: 1.55 }}>
        {confirm.message}
      </div>
      <div className="flex justify-end items-center gap-2">
        <button
          type="button"
          className="g-btn g-btn-secondary"
          onClick={onCancel}
          disabled={busy}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          className={`g-btn ${confirm.tone === 'danger' ? 'g-btn-danger' : 'g-btn-primary'}`}
          onClick={confirm.onConfirm}
          disabled={busy}
        >
          {busy && (
            <span
              className="g-spinner"
              style={{ borderColor: 'rgba(255,255,255,.4)', borderTopColor: '#fff' }}
            />
          )}
          {confirm.confirmLabel}
        </button>
      </div>
    </AppDialog>
  );
}
