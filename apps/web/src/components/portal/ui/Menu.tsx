// Dropdown + MenuItem — a small custom popover (spec §3.4): closes on outside
// click, `.menu` chrome with the pop animation, `MenuItem` rows with optional
// danger styling.
//
// NOTE (custom popover, not PrimeReact Menu): the prototype's dropdown is a
// trivial absolutely-positioned `.menu` with outside-click dismissal. A custom
// popover renders inside the `.portal-root` subtree (where `.menu` is scoped)
// with zero extra theming surface, and matches the prototype exactly — so we
// port it verbatim rather than theming PrimeReact's `Menu` via `pt`.
'use client';

import { cloneElement, isValidElement, useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

export interface DropdownProps {
  /** Trigger element; its `onClick` is augmented to toggle the menu. */
  trigger: React.ReactElement<{ onClick?: (e: React.MouseEvent) => void }>;
  align?: 'left' | 'right';
  width?: number | string;
  children?: React.ReactNode;
}

export function Dropdown({ trigger, align = 'right', width, children }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const triggerEl = isValidElement(trigger)
    ? cloneElement(trigger, {
        onClick: (e: React.MouseEvent) => {
          trigger.props.onClick?.(e);
          setOpen((o) => !o);
        },
      })
    : trigger;

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      {triggerEl}
      {open ? (
        <div
          className="menu"
          role="menu"
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            [align]: 0,
            zIndex: 'var(--z-dropdown)',
            width,
          }}
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

export interface MenuItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: string;
  danger?: boolean;
}

export function MenuItem({ icon, danger, children, className = '', ...rest }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      className={['menu-item', danger && 'danger', className].filter(Boolean).join(' ')}
      {...rest}
    >
      {icon ? <Icon name={icon} size={16} /> : null}
      {children}
    </button>
  );
}

/** Visual separator row (`.menu-sep`) inside a Dropdown. */
export function MenuSeparator() {
  // `.menu-sep` paints the 1px rule via background; reset the native <hr> border
  // so the semantic element renders identically to the previous styled div.
  return <hr className="menu-sep" style={{ border: 0 }} />;
}
