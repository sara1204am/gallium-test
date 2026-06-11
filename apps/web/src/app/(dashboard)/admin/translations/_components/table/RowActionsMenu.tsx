'use client';

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { OverlayPanel } from 'primereact/overlaypanel';
import { Icon, type IconName } from '../ui';
import type { ApiKey } from '@/lib/api/translations';

export interface RowActionsMenuProps {
  row: ApiKey;
  onEdit: (id: string) => void;
  onHistory: (id: string) => void;
  onDelete: (key: ApiKey) => void;
}

interface MenuItemDef {
  icon: IconName;
  label: string;
  ariaLabel: string;
  onClick: () => void;
  tone?: 'danger';
}

function MenuItem({
  icon,
  label,
  onClick,
  tone,
  ariaLabel,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  tone?: 'danger';
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      aria-label={ariaLabel}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        width: '100%',
        padding: '8px 10px',
        border: 'none',
        background: 'transparent',
        cursor: 'pointer',
        fontSize: 13,
        fontWeight: 500,
        color: tone === 'danger' ? 'var(--tm-danger)' : 'var(--tm-text)',
        borderRadius: 6,
        fontFamily: 'var(--tm-font)',
        textAlign: 'left',
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background =
          tone === 'danger' ? 'var(--tm-danger-light)' : 'var(--tm-surface-2)';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
      }}
    >
      <Icon name={icon} size={14} color="currentColor" />
      {label}
    </button>
  );
}

/**
 * Per-row kebab affordance (40px column) that opens a 3-item popover.
 * Mirrors the prototype `IconBtn name="kebab"` in root.jsx:217-219 — the kebab
 * sits at opacity 0.35 idle and animates to 1 on row hover. The popover
 * carries the same Edit / History / Delete items that the legacy 3-button
 * row exposed, but in a single column to match the ref's tighter action cell.
 */
export function RowActionsMenu({ row, onEdit, onHistory, onDelete }: RowActionsMenuProps) {
  const ref = useRef<OverlayPanel>(null);
  const t = useTranslations('translationManager.table');
  const tAria = useTranslations('translationManager.shell.aria');

  const items: MenuItemDef[] = [
    {
      icon: 'pencil',
      label: t('actionEdit'),
      ariaLabel: tAria('edit'),
      onClick: () => onEdit(row.id),
    },
    {
      icon: 'clock',
      label: t('actionHistory'),
      ariaLabel: tAria('history'),
      onClick: () => onHistory(row.id),
    },
    {
      icon: 'trash',
      label: t('actionDelete'),
      ariaLabel: tAria('delete'),
      tone: 'danger',
      onClick: () => onDelete(row),
    },
  ];

  return (
    <>
      <button
        type="button"
        className="tm-reset-btn tm-focusable"
        onClick={(e) => ref.current?.toggle(e)}
        title={t('actionActions')}
        aria-label={t('actionActions')}
        aria-haspopup="menu"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 28,
          height: 28,
          borderRadius: 7,
          color: 'var(--tm-text-2)',
          background: 'transparent',
          border: 'none',
          padding: 0,
          cursor: 'pointer',
        }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLButtonElement).style.background = 'var(--tm-border-light)';
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
        }}
      >
        <Icon name="kebab" size={15} color="currentColor" />
      </button>
      <OverlayPanel ref={ref} dismissable className="tm-root" style={{ padding: 4, minWidth: 180 }} appendTo={typeof document !== 'undefined' ? document.body : undefined}>
        <div role="menu" style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          {items.map((it) => (
            <MenuItem
              key={it.icon}
              icon={it.icon}
              label={it.label}
              ariaLabel={it.ariaLabel}
              tone={it.tone}
              onClick={() => {
                ref.current?.hide();
                it.onClick();
              }}
            />
          ))}
        </div>
      </OverlayPanel>
    </>
  );
}
