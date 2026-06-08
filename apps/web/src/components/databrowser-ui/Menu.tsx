'use client';

import { type ReactNode, useRef, useState } from 'react';
import { Icon } from '../alerts/Icon';
import { useClickOutside } from './useClickOutside';

// Menu — dropdown with a render-prop trigger and a flat item list. Items
// support icon / danger / disabled / separator / header / checkmark / hint.
// Closes on outside click + Esc. Reproduces the prototype's Menu.
export interface MenuItem {
  label?: string;
  icon?: string;
  danger?: boolean;
  disabled?: boolean;
  sep?: boolean;
  header?: string;
  checked?: boolean;
  hint?: string;
  keepOpen?: boolean;
  onClick?: () => void;
}

export interface MenuProps {
  trigger: (open: boolean, toggle: () => void) => ReactNode;
  items: MenuItem[];
  align?: 'left' | 'right';
  minWidth?: number;
  label?: string;
}

export function Menu({ trigger, items, align = 'right', minWidth = 200, label }: MenuProps) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useClickOutside(wrap, () => setOpen(false), open);

  return (
    <div className="g-menu-wrap" ref={wrap}>
      {trigger(open, () => setOpen((o) => !o))}
      {open && (
        <div className={`g-menu${align === 'left' ? ' left' : ''}`} style={{ minWidth }} role="menu">
          {label && <div className="g-menu-label">{label}</div>}
          {items.map((it, i) =>
            it.sep ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: separators/headers are positional and never reordered
              <div key={`sep-${i}`} className="g-menu-sep" />
            ) : it.header ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: positional header
              <div key={`hdr-${i}`} className="g-menu-label">
                {it.header}
              </div>
            ) : (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: static, non-reordered menu item list
                key={`item-${i}`}
                type="button"
                className={`g-menu-item${it.danger ? ' danger' : ''}`}
                disabled={it.disabled}
                role="menuitem"
                onClick={() => {
                  if (it.disabled) return;
                  it.onClick?.();
                  if (!it.keepOpen) setOpen(false);
                }}
              >
                {it.icon && <Icon name={it.icon} size={15} className="g-menu-ico" />}
                <span className="grow">
                  {it.label}
                  {it.hint && (
                    <span style={{ color: 'var(--g-subtle)', marginInlineStart: 6, fontSize: 12 }}>{it.hint}</span>
                  )}
                </span>
                {it.checked && <Icon name="check" size={11} className="check" />}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
