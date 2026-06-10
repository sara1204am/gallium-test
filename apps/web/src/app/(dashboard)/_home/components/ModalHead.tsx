'use client';

// Dashboard Builder — modal header (icon + title + subtitle + close button).
// Faithful port of the prototype `ModalHead`.

import type { CSSProperties } from 'react';
import { Button } from 'primereact/button';

export interface ModalHeadProps {
  /** PrimeIcon name (e.g. `pi-plus`) shown in the leading badge. */
  icon?: string;
  title: string;
  /** Optional subtitle line under the title. */
  sub?: string;
  onClose: () => void;
  /** Override the leading badge style (e.g. the danger variant in delete confirm). */
  iconStyle?: CSSProperties;
}

export function ModalHead({ icon, title, sub, onClose, iconStyle }: ModalHeadProps) {
  return (
    <div className="modal__head">
      {icon && <div className={`pi lead ${icon}`} style={iconStyle} />}
      <div>
        <div className="modal__title">{title}</div>
        {sub && <div className="modal__sub">{sub}</div>}
      </div>
      <Button
        icon="pi pi-times"
        text
        rounded
        severity="secondary"
        className="modal__close"
        onClick={onClose}
      />
    </div>
  );
}
