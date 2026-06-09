// Field — label + control + hint/error wrapper (`.field`, spec §3.4). Pass the
// control as `children`. Error takes precedence over hint and renders the
// `.field-error` row with a leading alert glyph.
import { Icon } from './Icon';

export interface FieldProps {
  label?: React.ReactNode;
  required?: boolean;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  /** Associates the label with the control for a11y. */
  htmlFor?: string;
  children?: React.ReactNode;
}

export function Field({ label, required, hint, error, htmlFor, children }: FieldProps) {
  return (
    <div className="field">
      {label ? (
        <label className="field-label" htmlFor={htmlFor}>
          {label}
          {required ? <span className="req">*</span> : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <span className="field-error">
          <Icon name="alertCircle" size={13} />
          {error}
        </span>
      ) : hint ? (
        <span className="field-hint">{hint}</span>
      ) : null}
    </div>
  );
}
