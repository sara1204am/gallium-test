// `<RouteModal>` — the shared modal shell for intercepted add/edit form routes.
//
// Built by MF-1 (Modal Forms, Wave 1) against the UX-0 `RouteModalProps`
// contract from `@ga10/shared`. Every `@modal/(.)…/page.tsx` interceptor wraps
// its chrome-agnostic form body in this component.
//
// Responsibilities:
//  - PrimeReact `Dialog` with a scrim; visual tokens aligned with the Form
//    Engine editor chrome.
//  - Close = navigate: the close button, ESC and scrim click all call
//    `router.back()` — the modal *is* the route.
//  - `size` presets (`sm | md | lg | fullscreen`), default `md`; collapses to
//    `fullscreen` below a mobile breakpoint.
//  - Focus trap + `aria-modal` (PrimeReact `Dialog`) + focus restore to the
//    trigger element on close.
//  - Dirty-guard: when `isDirty`, an intercepted close shows a discard-changes
//    confirm (reuses the PrimeReact `ConfirmDialog` pattern from
//    `DeleteConfirmDialog`).
//  - RTL via the document `dir` attribute.
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { ConfirmDialog } from 'primereact/confirmdialog';
import { Button } from 'primereact/button';
import type { RouteModalProps, RouteModalSize } from '@ga10/shared';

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

/**
 * Shared modal shell wrapping an intercepted add/edit form route.
 *
 */
export function RouteModal({ titleKey, size = 'md', children, isDirty = false }: RouteModalProps) {
  const router = useRouter();
  const t = useTranslations();
  const isMobile = useIsMobile();

  // Discard-changes guard visibility (only used when `isDirty`).
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // The element that had focus when the modal opened — focus is restored to it
  // on close so keyboard users return to the trigger (e.g. the "Add" button).
  const triggerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    triggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      // Restore focus after the dialog unmounts (route pop).
      triggerRef.current?.focus?.();
    };
  }, []);

  /** Pop the route — the actual "close". */
  const navigateBack = useCallback(() => {
    router.back();
  }, [router]);

  /**
   * Close request from the close button / ESC / scrim. When the hosted form is
   * dirty, intercept and show the discard-changes confirm instead of closing.
   */
  const requestClose = useCallback(() => {
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    navigateBack();
  }, [isDirty, navigateBack]);

  const fullscreen = size === 'fullscreen' || isMobile;
  const dir = typeof document !== 'undefined' ? document.dir || 'ltr' : 'ltr';

  return (
    <>
      <Dialog
        visible
        onHide={requestClose}
        header={t(titleKey)}
        modal
        draggable={false}
        resizable={false}
        // Scrim click and ESC route through `onHide` → `requestClose`, so the
        // dirty-guard applies to every close path.
        dismissableMask
        closeOnEscape
        maximized={fullscreen}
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
      </Dialog>

      {/* Dirty-guard — discard-changes confirm, reusing the DeleteConfirmDialog
          pattern (PrimeReact ConfirmDialog with an explicit footer). */}
      <ConfirmDialog
        visible={confirmDiscard}
        onHide={() => setConfirmDiscard(false)}
        icon="pi pi-exclamation-triangle"
        header={t('modal.discard.title')}
        message={t('modal.discard.message')}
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
                navigateBack();
              }}
            />
          </div>
        }
      />
    </>
  );
}
