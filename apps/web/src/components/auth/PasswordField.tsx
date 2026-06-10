'use client';

import { forwardRef, useState } from 'react';
import { AuthField, type AuthFieldProps } from './AuthField';
import { Icon } from './Icon';

export interface PasswordFieldProps extends Omit<AuthFieldProps, 'icon' | 'type' | 'trailing'> {
  /** Accessible labels for the show/hide toggle. */
  showLabel?: string;
  hideLabel?: string;
}

/**
 * Password field with a lock icon and an eye/eye-off show-hide toggle.
 * Mirrors the prototype `PasswordField` (a PrimeReact `<Password toggleMask>`
 * analogue). Forwards its ref to the inner <input> for React Hook Form.
 */
export const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(function PasswordField(
  { showLabel = 'Show password', hideLabel = 'Hide password', ...rest },
  ref,
) {
  const [show, setShow] = useState(false);
  return (
    <AuthField
      ref={ref}
      icon="lock"
      type={show ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          className="trailing-btn"
          tabIndex={-1}
          aria-label={show ? hideLabel : showLabel}
          onClick={() => setShow((s) => !s)}
        >
          <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
        </button>
      }
      {...rest}
    />
  );
});
