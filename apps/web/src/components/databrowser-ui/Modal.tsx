'use client';

import type { ReactNode } from 'react';
import { AppDialog } from '@/components/ui/AppDialog';
import { Icon } from '../alerts/Icon';
import { IconButton } from './IconButton';

export type ModalSize = 'sm' | 'md' | 'lg';

const SIZE_WIDTH: Record<ModalSize, string> = {
  sm: '420px',
  md: '560px',
  lg: '760px',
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
  return (
    <AppDialog
      visible={open}
      onHide={() => onClose?.()}
      header={
        <span className="flex items-center gap-2">
          {icon ? (
            <span className="flex items-center justify-center w-7 h-7 rounded-md bg-[var(--color-surface-2)] text-[var(--color-fg)]">
              <Icon name={icon} size={17} />
            </span>
          ) : null}
          <span style={{ minWidth: 0 }}>
            <span style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-.01em' }}>{title}</span>
            {sub ? (
              <span
                style={{
                  display: 'block',
                  fontSize: 12.5,
                  color: 'var(--color-muted)',
                  marginTop: 2,
                }}
              >
                {sub}
              </span>
            ) : null}
          </span>
        </span>
      }
      footer={footer}
      style={{ width: SIZE_WIDTH[size], maxWidth: '95vw' }}
    >
      {children}
    </AppDialog>
  );
}

// Re-export IconButton consumers may rely on.
export { IconButton };
