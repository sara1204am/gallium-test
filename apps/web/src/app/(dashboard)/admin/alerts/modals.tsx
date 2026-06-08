'use client';

// Local, state-driven modal primitives for the alerts module, ported 1:1 from
// the prototype's components.jsx (.g-overlay / .g-modal / .g-confirm markup).
// These replace the route-based @modal interceptors and PrimeReact's imperative
// confirmDialog: the list client drives everything through `view`/`confirm`
// state and renders these in place. ESC + overlay-click close (with an optional
// dirty guard for the create/edit forms).

import { type ReactNode, useEffect, useRef } from 'react';
import { Icon } from '@/components/alerts/Icon';
import { useFocusTrap } from '@/hooks/useFocusTrap';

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
  useEffect(() => {
    if (!open) return;
    function requestClose() {
      if (dirty && onDirtyClose) onDirtyClose();
      else onClose();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') requestClose();
    }
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, dirty, onClose, onDirtyClose]);

  const containerRef = useRef<HTMLDivElement>(null);
  useFocusTrap(containerRef, open);

  if (!open) return null;

  function requestClose() {
    if (dirty && onDirtyClose) onDirtyClose();
    else onClose();
  }

  return (
    <div
      className="g-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && closeOnOverlay) requestClose();
      }}
    >
      <div ref={containerRef} tabIndex={-1} className={`g-modal${size === 'lg' ? ' g-modal-lg' : ''}`} role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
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
  useEffect(() => {
    if (!confirm) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) onCancel();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [confirm, busy, onCancel]);

  const containerRef = useRef<HTMLDivElement>(null);
  useFocusTrap(containerRef, !!confirm);

  if (!confirm) return null;

  return (
    <div
      className="g-overlay"
      style={{ alignItems: 'center', zIndex: 150 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div ref={containerRef} tabIndex={-1} className="g-modal g-confirm" role="alertdialog" aria-modal="true">
        <div style={{ padding: '24px 24px 8px', display: 'flex', gap: 15 }}>
          <div className={`g-confirm-icon ${confirm.tone}`}>
            <Icon name={confirm.icon} size={21} />
          </div>
          <div style={{ paddingTop: 2 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--g-text)' }}>{confirm.title}</div>
            <div style={{ fontSize: 13.5, color: 'var(--g-muted)', marginTop: 6, lineHeight: 1.55 }}>{confirm.message}</div>
          </div>
        </div>
        <div className="g-modal-foot" style={{ background: 'transparent', borderTop: 'none', paddingTop: 8 }}>
          <span className="spacer" />
          <button type="button" className="g-btn g-btn-secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`g-btn ${confirm.tone === 'danger' ? 'g-btn-danger' : 'g-btn-primary'}`}
            onClick={confirm.onConfirm}
            disabled={busy}
          >
            {busy && <span className="g-spinner" style={{ borderColor: 'rgba(255,255,255,.4)', borderTopColor: '#fff' }} />}
            {confirm.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
