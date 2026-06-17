'use client';

import { forwardRef, useState, type CSSProperties, type ReactNode } from 'react';

export interface ChipProps {
  children: ReactNode;
  onClick?: () => void;
  active?: boolean;
  tone?: 'accent' | 'neutral';
  mono?: boolean;
  title?: string;
  style?: CSSProperties;
}

export const Chip = forwardRef<HTMLButtonElement, ChipProps>(function Chip(
  { children, onClick, active, tone = 'neutral', mono, title, style },
  ref,
) {
  const [hover, setHover] = useState(false);
  const isClickable = Boolean(onClick);
  const isAccent = tone === 'accent' || active;
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      title={title}
      className={`tm-chip${isClickable ? ' tm-chip--clickable' : ''}${isAccent ? ' tm-chip--accent' : ''}`}
      style={{
        fontFamily: mono ? 'var(--tm-mono)' : 'inherit',
        ...(isClickable && hover && !isAccent
          ? { background: 'var(--tm-surface)', borderColor: 'var(--tm-text-3)' }
          : {}),
        ...style,
      }}
    >
      {children}
    </button>
  );
});
