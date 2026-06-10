// Modal — centered overlay using the `.scrim` + `.modal` chrome (spec §3.4).
// ESC and scrim-click close; focus is trapped and restored to the trigger on
// close (useFocusTrap). Header (title + close) / scrollable body / optional
// footer with right-aligned actions.
//
// NOTE (deviation from the "wrap PrimeReact Dialog" guidance): the `.modal` /
// `.scrim` classes are scoped under `.portal-root` only and carry their own
// pop/blur animation. Rendering the prototype DOM verbatim (rather than mapping
// it onto PrimeReact's Dialog via `pt`) is the most faithful path to pixel
// parity and keeps the markup inside the `.portal-root` subtree where the CSS
// applies. It is a small, self-contained surface with a proper focus trap.
'use client';

import { IconButton } from './IconButton';
import { useFocusTrap } from './useFocusTrap';

export interface ModalProps {
  title: React.ReactNode;
  onClose: () => void;
  /** Accessible label for the close button. */
  closeLabel?: string;
  /** Optional explicit width (px or CSS length); defaults to the `.modal` rule. */
  width?: number | string;
  footer?: React.ReactNode;
  children?: React.ReactNode;
}

export function Modal({ title, onClose, closeLabel = 'Close', width, footer, children }: ModalProps) {
  const ref = useFocusTrap<HTMLDivElement>(true, onClose);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div
        ref={ref}
        className="modal"
        style={width ? { width } : undefined}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
      >
        <div className="modal-head">
          <h3 className="h-sec" style={{ fontSize: 17 }}>
            {title}
          </h3>
          <IconButton icon="x" label={closeLabel} onClick={onClose} />
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </>
  );
}
