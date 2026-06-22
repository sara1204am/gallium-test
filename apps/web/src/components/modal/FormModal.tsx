// `<FormModal>` — the controlled (state-driven) sibling of `<RouteModal>`.
//
// Same visual chrome and discard-changes guard as `RouteModal`, but it is NOT
// coupled to the router: visibility is driven by a `visible` prop and closing is
// a `onClose` callback. Use this for modals opened programmatically from a button
// (no intercepting route, no URL change), while `RouteModal` stays for the
// intercepted `@modal/(.)…` form routes.
//
// Responsibilities:
//  - PrimeReact `Dialog` (via `AppDialog`) with a scrim; tokens aligned with the
//    Form Engine editor chrome (identical look to `RouteModal`).
//  - Close = `onClose`: the close button, ESC and scrim click all request close.
//  - `size` presets (`sm | md | lg | fullscreen`), default `md`; collapses to
//    `fullscreen` below a mobile breakpoint.
//  - Dirty-guard: when `isDirty`, an intercepted close shows a discard-changes
//    confirm before calling `onClose`.
//  - RTL via the document `dir` attribute.
'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ConfirmDialog } from 'primereact/confirmdialog';
import { Button } from 'primereact/button';
import { AppDialog } from '@/components/ui/AppDialog';
import type { RouteModalSize } from '@ga10/shared';

/** Pixel width per size preset. `fullscreen` is handled via `maximized`. */
const SIZE_WIDTHS: Record<Exclude<RouteModalSize, 'fullscreen'>, string> = {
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

export interface FormModalProps {
  /** Controlled visibility. */
  visible: boolean;
  /** Called when the modal should close (after the discard-guard, if dirty). */
  onClose: () => void;
  /** next-intl key for the header title. */
  titleKey: string;
  /** Size preset; defaults to `md`. */
  size?: RouteModalSize;
  /** When dirty, closing via X / ESC / scrim asks to discard first. */
  isDirty?: boolean;
  /** Optional static footer (e.g. Cancel + Submit) pinned below the body. */
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Controlled modal shell wrapping a chrome-agnostic form body.
 */
export function FormModal({ visible, onClose, titleKey, size = 'md', isDirty = false, footer, children }: FormModalProps) {
  const t = useTranslations();
  const isMobile = useIsMobile();

  // Discard-changes guard visibility (only used when `isDirty`).
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  /**
   * Close request from the close button / ESC / scrim. When the hosted form is
   * dirty, intercept and show the discard-changes confirm instead of closing.
   */
  const requestClose = useCallback(() => {
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }, [isDirty, onClose]);

  const fullscreen = size === 'fullscreen' || isMobile;
  const dir = typeof document !== 'undefined' ? document.dir || 'ltr' : 'ltr';

  return (
    <>
      <AppDialog
        visible={visible}
        onHide={requestClose}
        header={t(titleKey)}
        dismissableMask
        closeOnEscape
        maximized={fullscreen}
        footer={footer}
        style={fullscreen ? undefined : { width: SIZE_WIDTHS[size], maxWidth: '95vw' }}
        contentClassName="route-modal__content"
        // a11y: PrimeReact `Dialog` applies a focus trap + `role="dialog"`;
        // make the modal semantics explicit and label it by its header text.
        aria-modal="true"
        aria-label={t(titleKey)}
        closeIcon="pi pi-times"
        pt={{
          // Honour document direction for RTL locales (RTL_STRATEGY.md modal row).
          root: { dir },
        }}
      >
        {children}
      </AppDialog>

      {/* Dirty-guard — discard-changes confirm, reusing the DeleteConfirmDialog
          pattern (PrimeReact ConfirmDialog with an explicit footer). */}
      <ConfirmDialog
        visible={confirmDiscard}
        onHide={() => setConfirmDiscard(false)}
        icon="pi pi-exclamation-triangle"
        header={t('modal.discard.title')}
        message={t('modal.discard.message')}
        pt={{ root: { className: 'g-confirm' } }}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              label={t('modal.discard.cancel')}
              severity="secondary"
              onClick={() => setConfirmDiscard(false)}
            />
            <Button
              label={t('modal.discard.confirm')}
              severity="danger"
              onClick={() => {
                setConfirmDiscard(false);
                onClose();
              }}
            />
          </div>
        }
      />
    </>
  );
}
