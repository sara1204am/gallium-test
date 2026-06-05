'use client';

import { useTranslations } from 'next-intl';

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
    <div className="g-menu-wrap">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          closeOthers();
        }}
        className={`g-btn g-btn-sm ${activeGroupBy ? 'g-btn-primary' : 'g-btn-secondary'}`}
      >
        <span className="pi pi-sitemap" style={{ fontSize: 12 }} aria-hidden="true" />
        {activeGroupBy
          ? t('group.activeLabel', { field: groupByOptions.find((o) => o.value === activeGroupBy)?.label ?? activeGroupBy })
          : t('group.by')}
      </button>
      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 198 }} onClick={() => setOpen(() => false)} />
          <div className="g-menu" style={{ right: 0, zIndex: 199, minWidth: 180 }} role="menu">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setActiveGroupBy('');
                setCollapsedGroups(new Set());
                setOpen(() => false);
              }}
              className="g-menu-item"
            >
              <span className="grow">{t('group.none')}</span>
              {!activeGroupBy && <span className="pi pi-check check" aria-hidden="true" />}
            </button>
            {groupByOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="menuitem"
                onClick={() => {
                  setActiveGroupBy(opt.value);
                  setCollapsedGroups(new Set());
                  setOpen(() => false);
                }}
                className="g-menu-item"
              >
                <span className="grow">{opt.label}</span>
                {activeGroupBy === opt.value && <span className="pi pi-check check" aria-hidden="true" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
