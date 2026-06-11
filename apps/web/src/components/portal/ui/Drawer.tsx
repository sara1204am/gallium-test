// Drawer — right-side sheet using the `.scrim` + `.drawer` chrome (spec §3.4),
// slides in 280ms. Same head/body/footer rhythm as Modal; ESC + scrim close,
// focus trapped and restored.
//
// NOTE (deviation from "wrap PrimeReact Sidebar"): the `.drawer` class is
// scoped under `.portal-root` and owns its slide-in animation, so rendering the
// prototype DOM verbatim is the most faithful path to parity. See Modal.tsx.
'use client';

import { IconButton } from './IconButton';
import { useFocusTrap } from './useFocusTrap';

export interface DrawerProps {
  title: React.ReactNode;
  onClose: () => void;
  closeLabel?: string;
  width?: number | string;
  footer?: React.ReactNode;
  children?: React.ReactNode;
}

export function Drawer({ title, onClose, closeLabel = 'Close', width, footer, children }: DrawerProps) {
  const ref = useFocusTrap<HTMLDivElement>(true, onClose);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div
        ref={ref}
        className="drawer"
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
        <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </>
  );
}
