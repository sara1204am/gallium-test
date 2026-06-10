'use client';

/**
 * Leaf form primitives for the Edit panel, ported from the design prototype
 * (`app/editpanel.jsx` → `FieldLabel`, `TextInput`). Token-only styling.
 *
 * These are presentational and stateless: validation/value state lives in the
 * parent `EditPanel`. Kept here so the panel body reads as composition.
 */
import type { CSSProperties, ReactNode } from 'react';
import { Icon, type IconName } from '../ui';

export interface FieldLabelProps {
  htmlFor?: string;
  children: ReactNode;
  /** Muted trailing hint, e.g. "· auto-derived". */
  hint?: ReactNode;
}

export function FieldLabel({ htmlFor, children, hint }: FieldLabelProps) {
  return (
    <label
      htmlFor={htmlFor}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        fontSize: 12,
        fontWeight: 600,
        color: 'var(--tm-text-2)',
        marginBottom: 6,
      }}
    >
      {children}
      {hint && <span style={{ fontWeight: 400, color: 'var(--tm-text-3)' }}>{hint}</span>}
    </label>
  );
}

export interface TextInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  mono?: boolean;
  error?: boolean;
  success?: boolean;
  /** Leading affordance icon. */
  icon?: IconName;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
}

/**
 * Single-line input matching the prototype `TextInput`: rounded 8px, optional
 * leading icon and trailing success/error glyph, mono font for key paths.
 */
export function TextInput({
  id,
  value,
  onChange,
  onBlur,
  placeholder,
  mono,
  error,
  success,
  icon,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
}: TextInputProps) {
  const borderColor = error
    ? 'var(--tm-danger)'
    : success
      ? 'var(--tm-success)'
      : 'var(--tm-border)';
  const inputStyle: CSSProperties = {
    width: '100%',
    padding: icon ? '9px 12px 9px 34px' : '9px 12px',
    borderRadius: 8,
    fontSize: 13.5,
    fontFamily: mono ? 'var(--tm-mono)' : 'var(--tm-font)',
    border: `1px solid ${borderColor}`,
    background: 'var(--tm-surface)',
    color: 'var(--tm-text)',
    outline: 'none',
  };
  return (
    <div style={{ position: 'relative' }}>
      {icon && (
        <Icon
          name={icon}
          size={15}
          color="var(--tm-text-3)"
          style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)' }}
        />
      )}
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        style={inputStyle}
      />
      {success && (
        <Icon
          name="check"
          size={15}
          color="var(--tm-success)"
          style={{ position: 'absolute', right: 11, top: '50%', transform: 'translateY(-50%)' }}
        />
      )}
      {error && (
        <Icon
          name="alertTriangle"
          size={15}
          color="var(--tm-danger)"
          style={{ position: 'absolute', right: 11, top: '50%', transform: 'translateY(-50%)' }}
        />
      )}
    </div>
  );
}
