'use client';

import { forwardRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon, type IconName } from './Icons';

export type BtnVariant = 'ghost' | 'outline' | 'primary' | 'publish' | 'danger';
export type BtnSize = 'sm' | 'md';

export interface BtnProps {
  children?: ReactNode;
  variant?: BtnVariant;
  size?: BtnSize;
  icon?: IconName;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  /** Optional small red badge (e.g. unread count). */
  badge?: number | string;
  disabled?: boolean;
  loading?: boolean;
  type?: 'button' | 'submit' | 'reset';
  style?: CSSProperties;
  'aria-label'?: string;
  title?: string;
}

/**
 * Button primitive matching tm-components.jsx `Btn` (lines 227–255). Variants:
 * ghost / outline / primary / publish (warm orange) / danger.
 *
 * The publish variant is intentionally NOT mapped to PrimeReact's primary —
 * its color is part of the design system (FR-UX-12 visual prominence).
 */
export const Btn = forwardRef<HTMLButtonElement, BtnProps>(function Btn(
  {
    children,
    variant = 'ghost',
    size = 'md',
    icon,
    onClick,
    badge,
    disabled = false,
    loading = false,
    type = 'button',
    style: extStyle,
    'aria-label': ariaLabel,
    title,
  },
  ref,
) {
  const [hover, setHover] = useState(false);
  const isDisabled = disabled || loading;

  const base: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    borderRadius: 6,
    border: 'none',
    cursor: isDisabled ? 'not-allowed' : 'pointer',
    fontFamily: 'var(--tm-font)',
    fontWeight: 500,
    fontSize: size === 'sm' ? 12 : 13,
    lineHeight: 1,
    transition: 'all 0.12s',
    position: 'relative',
    padding: size === 'sm' ? '5px 10px' : '7px 12px',
    opacity: isDisabled ? 0.55 : 1,
  };

  const variants: Record<BtnVariant, CSSProperties> = {
    ghost: {
      background: hover && !isDisabled ? '#f0f3fa' : 'transparent',
      color: 'var(--tm-text-2)',
    },
    outline: {
      background: hover && !isDisabled ? '#f0f3fa' : '#fff',
      color: 'var(--tm-text)',
      border: '1px solid var(--tm-border)',
    },
    primary: {
      background: hover && !isDisabled ? '#4a4de0' : '#5b5ef4',
      color: '#fff',
    },
    publish: {
      background: hover && !isDisabled ? '#c44618' : '#d95220',
      color: '#fff',
      fontWeight: 600,
      padding: '7px 14px',
    },
    danger: {
      background: hover && !isDisabled ? '#fee2e2' : 'transparent',
      color: '#b91c1c',
    },
  };

  return (
    <button
      ref={ref}
      type={type}
      onClick={isDisabled ? undefined : onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      disabled={isDisabled}
      aria-label={ariaLabel}
      title={title}
      style={{ ...base, ...variants[variant], ...extStyle }}
    >
      {loading ? (
        // Tiny inline spinner matching @keyframes spin from the module CSS.
        <span
          aria-hidden
          style={{
            width: 12,
            height: 12,
            border: '1.5px solid currentColor',
            borderTopColor: 'transparent',
            borderRadius: '50%',
            display: 'inline-block',
            animation: 'spin 0.7s linear infinite',
          }}
        />
      ) : icon ? (
        <Icon name={icon} size={13} color="currentColor" />
      ) : null}
      {children}
      {badge !== undefined && (
        <span
          style={{
            background: '#ef4444',
            color: '#fff',
            borderRadius: 99,
            fontSize: 10,
            fontWeight: 700,
            padding: '1px 5px',
            lineHeight: 1.4,
            marginLeft: 2,
          }}
        >
          {badge}
        </span>
      )}
    </button>
  );
});
