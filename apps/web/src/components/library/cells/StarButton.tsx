'use client';

// StarButton — toggle favorite/star icon button. Stops row-click propagation
// before invoking `onClick` (used inside clickable table rows / grid cards).

import type { MouseEvent } from 'react';
import { Icon } from '@/components/library/ui/Icon';

export interface StarButtonProps {
  active: boolean;
  onClick: (e?: MouseEvent) => void;
  label?: string;
}

export function StarButton({ active, onClick, label }: StarButtonProps) {
  function handleClick(e: MouseEvent) {
    e.stopPropagation();
    onClick(e);
  }
  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={label}
      aria-pressed={active}
      style={{
        background: 'none',
        border: 'none',
        cursor: 'pointer',
        padding: 5,
        borderRadius: 'var(--lib-radius-sm)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: active ? '#eab308' : 'var(--lib-fg-subtle)',
      }}
    >
      <Icon name={active ? 'starFill' : 'star'} size={13} color={active ? '#eab308' : undefined} />
    </button>
  );
}
