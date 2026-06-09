// Textarea — `.textarea` control (spec §3.4). When `maxLength` is set, a live
// `used/max` counter is rendered in the corner. Controlled via `value`.
import { forwardRef } from 'react';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { error, maxLength, value, className = '', ...rest },
  ref,
) {
  const count = typeof value === 'string' ? value.length : Array.isArray(value) ? value.join('').length : 0;
  return (
    <div style={{ position: 'relative' }}>
      <textarea
        ref={ref}
        className={['textarea', error && 'has-error', className].filter(Boolean).join(' ')}
        maxLength={maxLength}
        value={value}
        aria-invalid={error || undefined}
        {...rest}
      />
      {maxLength ? (
        <span
          style={{ position: 'absolute', right: 10, bottom: 8, fontSize: 11, color: 'var(--fg-muted)' }}
        >
          {count}/{maxLength}
        </span>
      ) : null}
    </div>
  );
});
