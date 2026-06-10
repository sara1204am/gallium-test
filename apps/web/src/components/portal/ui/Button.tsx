// Button — thin wrapper over the `.btn` portal.css classes (spec §3.4).
// Variants: primary | secondary | ghost | danger | danger-soft.
// Sizes: sm (32px) | md (40px) | lg (48px). `loading` swaps the leading icon
// for a spinner; `block` = full width.
import { forwardRef } from 'react';
import { Icon } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-soft';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Prototype icon name rendered before the label. */
  icon?: string;
  /** Prototype icon name rendered after the label. */
  iconRight?: string;
  block?: boolean;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', icon, iconRight, block, loading, children, className = '', disabled, ...rest },
  ref,
) {
  const cls = [
    'btn',
    `btn-${variant}`,
    size === 'sm' && 'btn-sm',
    size === 'lg' && 'btn-lg',
    block && 'btn-block',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  const glyphSize = size === 'sm' ? 15 : 17;
  return (
    <button ref={ref} className={cls} disabled={disabled || loading} {...rest}>
      {loading ? (
        <Icon name="loader" size={16} className="spin" />
      ) : icon ? (
        <Icon name={icon} size={glyphSize} />
      ) : null}
      {children}
      {iconRight && !loading ? <Icon name={iconRight} size={glyphSize} /> : null}
    </button>
  );
});
