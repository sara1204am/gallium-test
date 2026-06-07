'use client';

import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

interface SubmitButtonProps {
  children: ReactNode;
  /** Label shown while loading (defaults to children). */
  loadingLabel?: string;
  loading?: boolean;
  disabled?: boolean;
  /** One-shot attention pulse (Login CTA, first 1.7s). */
  pulse?: boolean;
  icon?: IconName | string;
  type?: 'submit' | 'button';
  onClick?: () => void;
}

/** Primary action button (48px, radius 12px, primary glow). */
export function SubmitButton({
  children,
  loadingLabel,
  loading,
  disabled,
  pulse,
  icon,
  type = 'submit',
  onClick,
}: SubmitButtonProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={`btn btn-primary${pulse && !loading && !disabled ? ' pulse' : ''}`}
    >
      {loading ? <span className="btn-spinner" /> : icon ? <Icon name={icon} size={18} /> : null}
      {loading ? (loadingLabel ?? children) : children}
    </button>
  );
}
