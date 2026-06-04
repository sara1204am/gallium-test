'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { Icon } from '../alerts/Icon';
import { IconButton } from './IconButton';

// Modal — bespoke `.g-modal` dialog with an optional header icon tile, title,
// sub, scrollable body and optional footer. Closes on overlay mousedown + Esc.
// Focus is trapped via the shared useFocusTrap hook (a11y). Reproduces the
// prototype's Modal.
export type ModalSize = 'sm' | 'md' | 'lg';

const SIZE_CLASS: Record<ModalSize, string> = {
  sm: 'g-modal-sm',
  md: 'g-modal-md',
  lg: 'g-modal-lg',
};

export interface ModalProps {
  open: boolean;
  onClose?: () => void;
  title: string;
  sub?: string;
  icon?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: ModalSize;
}

export function Modal({ open, onClose, title, sub, icon, children, footer, size = 'lg' }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="g-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className={`g-modal ${SIZE_CLASS[size]}`} role="dialog" aria-modal="true" aria-label={title} ref={dialogRef}>
        <div className="g-modal-head">
          {icon && (
            <div className="icon">
              <Icon name={icon} size={17} />
            </div>
          )}
          <div style={{ flex: '1 1 auto', minWidth: 0 }}>
            <div className="mh-title">{title}</div>
            {sub && <div className="mh-sub">{sub}</div>}
          </div>
          <div className="mh-close">
            <IconButton icon="x" title="Close" onClick={onClose} />
          </div>
        </div>
        <div className="g-modal-body">{children}</div>
        {footer && <div className="g-modal-foot">{footer}</div>}
      </div>
    </div>
  );
}
