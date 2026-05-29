// `Modal` — the shared modal shell for the Library redesign.
//
// Unlike `components/modal/RouteModal`, which is route-driven (close ==
// `router.back()`), this shell is **store/overlay-driven**: it is controlled
// by `visible` + `onHide` so the detail modal can navigate prev/next without
// changing the URL. It mirrors RouteModal's focus-trap / ESC / scrim-click /
// RTL / size-preset behaviour, all of which PrimeReact `Dialog` provides.
'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Dialog } from 'primereact/dialog';

export type ModalSize = 'sm' | 'md' | 'lg' | 'fullscreen';

/** Pixel width per size preset. `fullscreen` is handled via `maximized`. */
const SIZE_WIDTHS: Record<Exclude<ModalSize, 'fullscreen'>, string> = {
  sm: '480px',
  md: '640px',
  lg: '900px',
};

/** Below this viewport width every preset collapses to a full-screen sheet. */
const MOBILE_BREAKPOINT_PX = 640;

/**
 * Tracks whether the viewport is below the mobile breakpoint.
 * SSR-safe: starts `false`, corrects on mount + on resize.
 */
function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT_PX - 1}px)`);
    const sync = () => setIsMobile(mql.matches);
    sync();
    mql.addEventListener('change', sync);
    return () => mql.removeEventListener('change', sync);
  }, []);

  return isMobile;
}

export interface ModalProps {
  /** Whether the modal is open. */
  visible: boolean;
  /** Close request — fired by the close button, ESC, and scrim click. */
  onHide: () => void;
  children: ReactNode;
  /** Header content. Ignored when `hideHeader` is set. */
  header?: ReactNode;
  /** Size preset; defaults to `md`. Collapses to fullscreen below 640px. */
  size?: ModalSize;
  /** Hide the header chrome entirely (the detail modal renders its own). */
  hideHeader?: boolean;
  /**
   * Explicit width override (e.g. `'780px'`). Takes precedence over `size`
   * when not fullscreen. Useful for the detail modal's 780px layout.
   */
  width?: string;
}

export function Modal({
  visible,
  onHide,
  children,
  header,
  size = 'md',
  hideHeader = false,
  width,
}: ModalProps) {
  const isMobile = useIsMobile();
  const fullscreen = size === 'fullscreen' || isMobile;
  const dir = typeof document !== 'undefined' ? document.dir || 'ltr' : 'ltr';

  const resolvedWidth = width ?? SIZE_WIDTHS[size === 'fullscreen' ? 'lg' : size];

  return (
    <Dialog
      visible={visible}
      onHide={onHide}
      header={hideHeader ? undefined : header}
      showHeader={!hideHeader}
      modal
      draggable={false}
      resizable={false}
      maximizable={false}
      // Scrim click and ESC both route through `onHide`.
      dismissableMask
      closeOnEscape
      blockScroll
      maximized={fullscreen}
      style={fullscreen ? undefined : { width: resolvedWidth, maxWidth: '95vw' }}
      // a11y: PrimeReact `Dialog` applies a focus trap + `role="dialog"` +
      // focus restore to the trigger on close. Make semantics explicit.
      aria-modal="true"
      closeIcon="pi pi-times"
      // Honour document direction for RTL locales.
      pt={{ root: { dir } }}
    >
      {children}
    </Dialog>
  );
}
