'use client';

import { useTranslations } from 'next-intl';
import { cl } from '../styles';

// ─── Group-by dropdown ─────────────────────────────────────────────────────────

interface GroupByMenuProps {
  groupByOptions: Array<{ label: string; value: string }>;
  activeGroupBy: string;
  setActiveGroupBy: (v: string) => void;
  setCollapsedGroups: (v: Set<string>) => void;
  open: boolean;
  setOpen: (updater: (v: boolean) => boolean) => void;
  closeOthers: () => void;
}

export function GroupByMenu({
  groupByOptions,
  activeGroupBy,
  setActiveGroupBy,
  setCollapsedGroups,
  open,
  setOpen,
  closeOthers,
}: GroupByMenuProps) {
  const t = useTranslations('dataBrowser');

  return (
    <div className={cl.popoverWrap}>
      <button type="button"
        onClick={() => { setOpen((v) => !v); closeOthers(); }}
        className={[cl.toolbarBtnOutlined, activeGroupBy ? cl.toolbarBtnActive : ''].join(' ')}>
        <span className="pi pi-sitemap" style={{ fontSize: 12 }} />
        {activeGroupBy
          ? t('group.activeLabel', { field: groupByOptions.find((o) => o.value === activeGroupBy)?.label ?? activeGroupBy })
          : t('group.by')}
      </button>
      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 198 }} onClick={() => setOpen(() => false)} />
          <div className={cl.popover} style={{ minWidth: 170, right: 0, zIndex: 199 }}>
            <button type="button" onClick={() => { setActiveGroupBy(''); setCollapsedGroups(new Set()); setOpen(() => false); }}
              className={cl.menuItem}>
              {!activeGroupBy && <span className="pi pi-check" style={{ fontSize: 11, color: 'var(--color-primary)', marginRight: 6 }} />}
              {t('group.none')}
            </button>
            {groupByOptions.map((opt) => (
              <button key={opt.value} type="button"
                onClick={() => { setActiveGroupBy(opt.value); setCollapsedGroups(new Set()); setOpen(() => false); }}
                className={cl.menuItem} style={{ fontWeight: activeGroupBy === opt.value ? 600 : 400 }}>
                {activeGroupBy === opt.value && <span className="pi pi-check" style={{ fontSize: 11, color: 'var(--color-primary)', marginRight: 6 }} />}
                {opt.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
