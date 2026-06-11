// Input — `.input` control (spec §3.4). Optional leading icon (renders inside
// an `.input-group` with an `.input-icon-left` pad); `error` toggles the
// `.has-error` danger border.
import { forwardRef } from 'react';
import { Icon } from './Icon';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** Prototype icon name shown on the leading edge. */
  icon?: string;
  error?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { icon, error, className = '', ...rest },
  ref,
) {
  const el = (
    <input
      ref={ref}
      className={['input', icon && 'input-icon-left', error && 'has-error', className]
        .filter(Boolean)
        .join(' ')}
      aria-invalid={error || undefined}
      {...rest}
    />
  );
  if (!icon) return el;
  return (
    <div className="input-group">
      <span className="lead">
        <Icon name={icon} size={17} />
      </span>
      {el}
    </div>
  );
});
