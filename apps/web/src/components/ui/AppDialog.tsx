'use client';

import type { ReactNode, CSSProperties } from 'react';
import { Dialog } from 'primereact/dialog';

export interface AppDialogProps {
  visible: boolean;
  onHide: () => void;
  header?: ReactNode;
  footer?: ReactNode;
  hideHeader?: boolean;
  showHeader?: boolean;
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
  transitionOptions?: object;
  onShow?: () => void;
  appendTo?: HTMLElement | 'self' | null;
  id?: string;
  baseZIndex?: number;
  keepInViewport?: boolean;
  position?: 'center' | 'top' | 'bottom' | 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  minX?: number;
  minY?: number;
  onClick?: (event: React.MouseEvent<HTMLElement>) => void;
  onMaskClick?: (event: React.MouseEvent<HTMLElement>) => void;
  onDragStart?: (event: React.MouseEvent<HTMLElement>) => void;
  onDrag?: (event: React.MouseEvent<HTMLElement>) => void;
  onDragEnd?: (event: React.MouseEvent<HTMLElement>) => void;
  onResizeStart?: (event: React.MouseEvent<HTMLElement>) => void;
  onResize?: (event: React.MouseEvent<HTMLElement>) => void;
  onResizeEnd?: (event: React.MouseEvent<HTMLElement>) => void;
  onMaximize?: (event: { originalEvent: React.MouseEvent<HTMLElement>; maximized: boolean }) => void;
  focusOnShow?: boolean;
  showCloseIcon?: boolean;
  maskStyle?: CSSProperties;
  maskClassName?: string;
  ariaCloseIconLabel?: string;
  pt?: object;
  children: ReactNode;
}

export function AppDialog({
  visible,
  onHide,
  header,
  footer,
  hideHeader,
  showHeader,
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
  transitionOptions,
  onShow,
  appendTo,
  id,
  baseZIndex,
  keepInViewport,
  position,
  minX,
  minY,
  onClick,
  onMaskClick,
  onDragStart,
  onDrag,
  onDragEnd,
  onResizeStart,
  onResize,
  onResizeEnd,
  onMaximize,
  focusOnShow,
  showCloseIcon = true,
  maskStyle,
  maskClassName,
  ariaCloseIconLabel,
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
      showHeader={showHeader ?? !hideHeader}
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
      transitionOptions={transitionOptions as never}
      onShow={onShow}
      appendTo={appendTo as never}
      id={id}
      baseZIndex={baseZIndex}
      keepInViewport={keepInViewport}
      position={position}
      minX={minX}
      minY={minY}
      onClick={onClick}
      onMaskClick={onMaskClick}
      onDragStart={onDragStart}
      onDrag={onDrag}
      onDragEnd={onDragEnd}
      onResizeStart={onResizeStart}
      onResize={onResize}
      onResizeEnd={onResizeEnd}
      onMaximize={onMaximize}
      focusOnShow={focusOnShow}
      showCloseIcon={showCloseIcon}
      maskStyle={maskStyle}
      maskClassName={maskClassName}
      ariaCloseIconLabel={ariaCloseIconLabel ?? 'Close'}
      pt={pt as never}
    >
      {children}
    </Dialog>
  );
}
