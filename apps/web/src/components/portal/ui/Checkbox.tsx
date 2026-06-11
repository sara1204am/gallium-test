// Checkbox — custom 18px box (`.checkbox`) with an optional inline label
// (spec §3.4).
import { forwardRef } from 'react';

export interface CheckboxProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: React.ReactNode;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, className = '', ...rest },
  ref,
) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14 }}>
      <input ref={ref} type="checkbox" className={`checkbox ${className}`.trim()} {...rest} />
      {label != null ? <span>{label}</span> : null}
    </label>
  );
});
