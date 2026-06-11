'use client';

import { forwardRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon, type IconName } from './Icons';

export type BtnVariant = 'ghost' | 'outline' | 'primary' | 'publish' | 'danger' | 'ai' | 'subtle';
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

  // Variant palettes aligned to the prototype `Btn` (ui.jsx lines 14–24),
  // consuming --tm-* tokens. `ai` (violet) and `subtle` are added because the
  // redesign uses them widely for AI affordances; `danger` is solid per the
  // prototype (ghost-red destructive actions use `ghost` + a colour override).
  const variants: Record<BtnVariant, CSSProperties> = {
    ghost: {
      background: hover && !isDisabled ? 'var(--tm-accent-light)' : 'transparent',
      color: 'var(--tm-text-2)',
    },
    outline: {
      background: hover && !isDisabled ? 'var(--tm-surface-2)' : 'var(--tm-surface)',
      color: 'var(--tm-text)',
      border: '1px solid var(--tm-border)',
    },
    primary: {
      background: hover && !isDisabled ? 'var(--tm-accent-2)' : 'var(--tm-accent)',
      color: '#fff',
    },
    publish: {
      background: hover && !isDisabled ? 'var(--tm-publish-2)' : 'var(--tm-publish)',
      color: '#fff',
      fontWeight: 600,
      padding: '7px 14px',
    },
    ai: {
      background: hover && !isDisabled ? 'var(--tm-ai-2)' : 'var(--tm-ai)',
      color: '#fff',
    },
    subtle: {
      background: hover && !isDisabled ? 'var(--tm-accent-light)' : 'var(--tm-accent-tint)',
      color: 'var(--tm-accent)',
    },
    danger: {
      background: hover && !isDisabled ? '#bb332e' : 'var(--tm-danger)',
      color: '#fff',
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
