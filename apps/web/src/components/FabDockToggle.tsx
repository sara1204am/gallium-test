'use client';
import type React from 'react';
import { useTranslations } from 'next-intl';
import { useFabDockStore } from '@/store/fab-dock.store';

// Minimize/expand toggle for the bottom-right floating FAB dock. When expanded it
// sits as a small chevron above the stack; when collapsed it becomes the lone
// corner button (the FABs themselves hide via the shared store).
export function FabDockToggle() {
  const collapsed = useFabDockStore((s) => s.collapsed);
  const toggle = useFabDockStore((s) => s.toggle);
  const t = useTranslations('common');
  const label = collapsed ? t('fabsShow') : t('fabsHide');

  const style: React.CSSProperties = {
    position: 'fixed',
    right: collapsed ? 16 : 24,
    bottom: collapsed ? 22 : 178,
    width: collapsed ? 40 : 24,
    height: collapsed ? 40 : 24,
    borderRadius: '50%',
    border: '1px solid var(--color-border, #e5e7eb)',
    background: 'var(--color-surface-raised, #ffffff)',
    color: 'var(--color-muted, #6b7280)',
    display: 'grid',
    placeItems: 'center',
    cursor: 'pointer',
    zIndex: 64,
    boxShadow: 'var(--g-shadow, 0 2px 10px rgba(0,0,0,0.14))',
    transition: 'right .16s ease, bottom .16s ease, width .16s ease, height .16s ease',
  };

  return (
    <button type="button" className="no-print" onClick={toggle} style={style} aria-label={label} title={label}>
      <i className={`pi ${collapsed ? 'pi-angle-up' : 'pi-angle-down'}`} style={{ fontSize: collapsed ? 18 : 13 }} />
    </button>
  );
}
