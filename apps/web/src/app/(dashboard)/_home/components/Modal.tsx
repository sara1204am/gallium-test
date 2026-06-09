'use client';

// Dashboard Builder — shared modal shell.
//
// A thin wrapper over PrimeReact `Dialog` styled with the prototype's
// `.modal__*` classes (ported into `dashboard.css` by the widget agent). We
// hide the PrimeReact header chrome and render the prototype's own rich head
// (`<ModalHead>`) + body/foot inside the dialog content, exactly like the
// prototype's `Modal`/`ModalHead`.
//
// NOTE: this branch (off `dev`) does not yet ship `@/components/ui/AppDialog`
// (added in the toast/modal-standardization branch). We wrap `Dialog` directly
// and mirror AppDialog's safe defaults here: header hidden, mask dismissable,
// not draggable/resizable, scroll blocked.

import type { ReactNode } from 'react';
import { Dialog } from 'primereact/dialog';

export interface ModalProps {
  /** Controlled visibility — the orchestrator's modal state machine drives this. */
  visible: boolean;
  /** Close request (mask click / ESC / close button). */
  onHide: () => void;
  /** Dialog width in px (defaults to 480, matching the prototype). */
  width?: number;
  children: ReactNode;
}

/**
 * The prototype `Modal` shell. Renders a PrimeReact `Dialog` with no header (the
 * rich head lives in `children` via `<ModalHead>`), a dismissable mask, and the
 * prototype width sizing (`width` px, capped at `94vw`).
 */
export function Modal({ visible, onHide, width = 480, children }: ModalProps) {
  return (
    <Dialog
      visible={visible}
      onHide={onHide}
      modal
      showHeader={false}
      dismissableMask
      blockScroll
      draggable={false}
      resizable={false}
      // The dialog portals to `document.body`, outside the page's `.dashb`
      // wrapper. Re-apply `dashb` on the dialog root (and mask) so the module's
      // `.dashb .modal__* / .cat-card / .seg …` rules reach the portalled
      // content; `dashb-menu` matches the same convention used for popup menus.
      className="dashb dashb-modal"
      maskClassName="dashb"
      contentClassName="gmodal-content"
      style={{ width: `${width}px`, maxWidth: '94vw' }}
    >
      {children}
    </Dialog>
  );
}
