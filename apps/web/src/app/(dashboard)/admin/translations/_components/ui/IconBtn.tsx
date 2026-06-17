'use client';

import { forwardRef, useState, type CSSProperties } from 'react';
import { Icon, type IconName } from './Icons';

export interface IconBtnProps {
  name: IconName;
  size?: number;
  color?: string;
  title?: string;
  disabled?: boolean;
  onClick?: () => void;
  style?: CSSProperties;
  'aria-label'?: string;
}

export const IconBtn = forwardRef<HTMLButtonElement, IconBtnProps>(function IconBtn(
  { name, size = 16, color = 'currentColor', title, disabled, onClick, style, 'aria-label': ariaLabel },
  ref,
) {
  const [hover, setHover] = useState(false);
  return (
    <button
      ref={ref}
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 28,
        height: 28,
        borderRadius: 7,
        color: disabled ? 'var(--tm-text-3)' : color,
        background: hover && !disabled ? 'var(--tm-border-light)' : 'transparent',
        border: 'none',
        cursor: disabled ? 'not-allowed' : 'pointer',
        transition: 'background 0.12s, color 0.12s',
        padding: 0,
        ...style,
      }}
    >
      <Icon name={name} size={size} color="currentColor" />
    </button>
  );
});
