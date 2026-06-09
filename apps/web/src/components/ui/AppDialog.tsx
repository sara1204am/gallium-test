'use client';

import type { ReactNode, CSSProperties } from 'react';
import { Dialog } from 'primereact/dialog';

export interface AppDialogProps {
  visible: boolean;
  onHide: () => void;
  header?: ReactNode;
  footer?: ReactNode;
  hideHeader?: boolean;
  draggable?: boolean;
  resizable?: boolean;
  closable?: boolean;
  modal?: boolean;
  dismissableMask?: boolean;
  closeOnEscape?: boolean;
  blockScroll?: boolean;
  maximizable?: boolean;
  maximized?: boolean;
  style?: CSSProperties;
  contentStyle?: CSSProperties;
  contentClassName?: string;
  className?: string;
  closeIcon?: ReactNode;
  pt?: object;
  children: ReactNode;
}

export function AppDialog({
  visible,
  onHide,
  header,
  footer,
  hideHeader,
  draggable = true,
  resizable = true,
  closable = true,
  modal = true,
  dismissableMask,
  closeOnEscape,
  blockScroll = true,
  maximizable = false,
  maximized = false,
  style,
  contentStyle,
  contentClassName,
  className,
  closeIcon,
  pt,
  children,
}: AppDialogProps) {
  // D6: non-dismissible dialogs must not be draggable or resizable.
  const canDrag = draggable && closable;
  const canResize = resizable && closable;
  const canDismissMask = dismissableMask ?? closable;
  const canCloseOnEscape = closeOnEscape ?? closable;

  return (
    <Dialog
      visible={visible}
      onHide={onHide}
      header={hideHeader ? undefined : header}
      footer={footer}
      showHeader={!hideHeader}
      modal={modal}
      closable={closable}
      closeOnEscape={canCloseOnEscape}
      dismissableMask={canDismissMask}
      blockScroll={blockScroll}
      draggable={canDrag}
      resizable={canResize}
      maximizable={maximizable}
      maximized={maximized}
      style={style}
      contentStyle={contentStyle}
      contentClassName={contentClassName}
      className={className}
      closeIcon={closeIcon}
      pt={pt as never}
    >
      {children}
    </Dialog>
  );
}
