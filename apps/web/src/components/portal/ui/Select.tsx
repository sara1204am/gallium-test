// Select — native `<select>` (`.select`) with a custom chevron affix so it
// matches the rest of the form controls (spec §3.4). Pass `<option>`s as
// children.
import { forwardRef } from 'react';
import { Icon } from './Icon';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  error?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { children, error, className = '', ...rest },
  ref,
) {
  return (
    <div className="input-group">
      <select
        ref={ref}
        className={['select', error && 'has-error', className].filter(Boolean).join(' ')}
        style={{ appearance: 'none', paddingRight: 36, cursor: 'pointer' }}
        aria-invalid={error || undefined}
        {...rest}
      >
        {children}
      </select>
      <span className="input-affix" style={{ pointerEvents: 'none', right: 12 }}>
        <Icon name="chevDown" size={16} color="var(--fg-muted)" />
      </span>
    </div>
  );
});
