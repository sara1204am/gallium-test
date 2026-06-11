// PasswordInput — `.input` with a leading lock glyph and a trailing eye toggle
// that flips visibility (spec §3.4). The toggle's `aria-label` is provided by
// the caller so it can be localized (`showLabel`/`hideLabel`); both default to
// generic English to keep the primitive usable standalone.
'use client';

import { forwardRef, useState } from 'react';
import { Icon } from './Icon';

export interface PasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  error?: boolean;
  /** Accessible label for the toggle when the password is hidden. */
  showLabel?: string;
  /** Accessible label for the toggle when the password is shown. */
  hideLabel?: string;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(function PasswordInput(
  { error, className = '', showLabel = 'Show password', hideLabel = 'Hide password', ...rest },
  ref,
) {
  const [show, setShow] = useState(false);
  return (
    <div className="input-group">
      <span className="lead">
        <Icon name="lock" size={17} />
      </span>
      <input
        ref={ref}
        type={show ? 'text' : 'password'}
        className={['input', 'input-icon-left', error && 'has-error', className]
          .filter(Boolean)
          .join(' ')}
        aria-invalid={error || undefined}
        {...rest}
      />
      <span className="input-affix">
        <button
          type="button"
          className="icon-btn"
          style={{ width: 34, height: 34 }}
          onClick={() => setShow((s) => !s)}
          aria-label={show ? hideLabel : showLabel}
          title={show ? hideLabel : showLabel}
        >
          <Icon name={show ? 'eyeOff' : 'eye'} size={17} />
        </button>
      </span>
    </div>
  );
});
