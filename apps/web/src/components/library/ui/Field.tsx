// `Field` — form field wrapper: optional label + children + optional error.
//
// Label/error text are supplied by the caller (already translated). When a
// `htmlFor` is provided the label is associated with the control for a11y.
import { useId, type ReactNode } from 'react';

export interface FieldProps {
  /** Field label (translated by the caller). Omit for unlabeled controls. */
  label?: string;
  /** The input/control. */
  children: ReactNode;
  /** Error message (translated by the caller); renders below the control. */
  error?: string;
  /** Marks the field required (adds a visual asterisk to the label). */
  required?: boolean;
  /** `id` of the control the label points to (a11y `for`/`id` association). */
  htmlFor?: string;
}

export function Field({ label, children, error, required, htmlFor }: FieldProps) {
  const errorId = useId();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {label ? (
        <label
          htmlFor={htmlFor}
          style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--lib-fg-muted)' }}
        >
          {label}
          {required ? <span style={{ color: 'var(--p-red-500, #ef4444)' }}> *</span> : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <span id={errorId} role="alert" style={{ fontSize: 12, color: 'var(--p-red-500, #ef4444)' }}>
          {error}
        </span>
      ) : null}
    </div>
  );
}
