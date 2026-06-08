'use client';

import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

type NativeInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'className'>;

export interface AuthFieldProps extends NativeInputProps {
  id: string;
  label?: ReactNode;
  labelAside?: ReactNode;
  icon?: IconName | string;
  error?: string | null;
  hint?: ReactNode;
  /** Right-aligned element rendered inside the input wrap (e.g. eye toggle). */
  trailing?: ReactNode;
}

/**
 * Text/email field — ported from the prototype `AuthField`. Forwards its ref to
 * the underlying <input> so it drops straight into React Hook Form via
 * `{...register('email')}`. Shows an animated focus halo, an inline error with
 * `role="alert"`, and `aria-invalid` / `aria-describedby` wiring.
 */
export const AuthField = forwardRef<HTMLInputElement, AuthFieldProps>(function AuthField(
  { id, label, labelAside, icon, error, hint, trailing, type = 'text', onFocus, onBlur, ...rest },
  ref,
) {
  const [halo, setHalo] = useState(false);
  const errId = `${id}-err`;
  return (
    <div className="field">
      {label && (
        // The label row keeps the optional aside (e.g. a "Forgot?" link) OUTSIDE
        // the <label> so it never leaks into the input's accessible name — the
        // field must announce as just "Password", not "Password Forgot?".
        <div className="field-label">
          <label htmlFor={id}>{label}</label>
          {labelAside && <span className="label-aside">{labelAside}</span>}
        </div>
      )}
      <div className={`input-wrap${halo ? ' focus-halo' : ''}`}>
        {icon && (
          <span className="input-icon">
            <Icon name={icon} size={18} />
          </span>
        )}
        <input
          id={id}
          ref={ref}
          type={type}
          onFocus={(e) => {
            setHalo(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setHalo(false);
            onBlur?.(e);
          }}
          onAnimationEnd={() => setHalo(false)}
          className={`auth-input${icon ? ' has-icon' : ''}${trailing ? ' has-trailing' : ''}${error ? ' invalid' : ''}`}
          aria-invalid={!!error}
          aria-describedby={error ? errId : undefined}
          {...rest}
        />
        {trailing}
      </div>
      {error ? (
        <div className="field-error" id={errId} role="alert" aria-live="assertive">
          <Icon name="alert" size={13} />
          {error}
        </div>
      ) : hint ? (
        <div className="field-hint">{hint}</div>
      ) : null}
    </div>
  );
});
