'use client';

import type { ReactNode } from 'react';
import { Icon } from './Icon';

interface PasskeyButtonProps {
  children: ReactNode;
  loadingLabel?: string;
  loading?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

/** Secondary passkey (WebAuthn) button with a fingerprint glyph. */
export function PasskeyButton({ children, loadingLabel, loading, disabled, onClick }: PasskeyButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      className="btn btn-secondary"
    >
      {loading ? <span className="btn-spinner" /> : <Icon name="fingerprint" size={19} />}
      {loading ? (loadingLabel ?? children) : children}
    </button>
  );
}
