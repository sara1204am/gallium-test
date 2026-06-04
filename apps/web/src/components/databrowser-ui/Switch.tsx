'use client';

import type { ReactNode } from 'react';

// Switch — 38×22 toggle (`.g-switch`). Optional trailing label wraps it in a
// clickable <label>. Reproduces the prototype's Switch.
export interface SwitchProps {
  checked?: boolean;
  onChange?: (next: boolean) => void;
  label?: ReactNode;
  ariaLabel?: string;
  disabled?: boolean;
}

export function Switch({ checked = false, onChange, label, ariaLabel, disabled }: SwitchProps) {
  const button = (
    <button
      type="button"
      className={`g-switch${checked ? ' on' : ''}`}
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
    >
      <i />
    </button>
  );
  if (!label) return button;
  return (
    <label
      style={{ display: 'inline-flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13.5 }}
    >
      {button}
      <span>{label}</span>
    </label>
  );
}
