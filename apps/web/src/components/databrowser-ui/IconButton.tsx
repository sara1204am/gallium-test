'use client';

import { Icon } from '../alerts/Icon';

// IconButton — 30×30 bordered icon button (`.g-iconbtn`). Toolbar utilities
// (settings, export, refresh) and inline controls. `title` doubles as the
// accessible name.
export interface IconButtonProps {
  icon: string;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  title?: string;
  className?: string;
}

export function IconButton({ icon, onClick, active, disabled, title, className = '' }: IconButtonProps) {
  return (
    <button
      type="button"
      className={`g-iconbtn${active ? ' active' : ''} ${className}`.trim()}
      disabled={disabled}
      title={title}
      aria-label={title}
      onClick={onClick}
    >
      <Icon name={icon} size={14} />
    </button>
  );
}
