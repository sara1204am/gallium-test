'use client';

import { useTranslations } from 'next-intl';
import type { SavedView } from '../types';
import { cl } from '../styles';

// ─── Saved views dropdown ──────────────────────────────────────────────────────

interface SavedViewsMenuProps {
  views: SavedView[];
  viewName: string;
  setViewName: (v: string) => void;
  onSaveView: () => void;
  onApplyView: (id: string) => void;
  onDeleteView: (id: string) => void;
  open: boolean;
  setOpen: (updater: (v: boolean) => boolean) => void;
  closeOthers: () => void;
}

export function SavedViewsMenu({
  views,
  viewName,
  setViewName,
  onSaveView,
  onApplyView,
  onDeleteView,
  open,
  setOpen,
  closeOthers,
}: SavedViewsMenuProps) {
  const t = useTranslations('dataBrowser');

  return (
    <div className={cl.popoverWrap}>
      <button type="button"
        onClick={() => { setOpen((v) => !v); closeOthers(); }}
        className={cl.toolbarBtnOutlined}>
        <span className="pi pi-bookmark" style={{ fontSize: 12 }} />
        {t('viewsBtn')}
      </button>
      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 198 }} onClick={() => setOpen(() => false)} />
          <div className={cl.popover} style={{ minWidth: 260, right: 0, zIndex: 199 }}>
            <div className={cl.viewsPanelRow}>
              <input type="text" placeholder={t('view.namePlaceholder')} value={viewName} onChange={(e) => setViewName(e.target.value)} className={cl.viewNameInput} />
              <button type="button" onClick={onSaveView} disabled={!viewName.trim()} className={cl.toolbarBtn}>{t('view.saveCurrent')}</button>
            </div>
            {views.length > 0 && (
              <div className={cl.viewsList}>
                {views.map((v) => (
                  <div key={v.id} className={cl.viewItem}>
                    <button type="button" onClick={() => onApplyView(v.id)} className={cl.viewNameBtn}>{v.name}</button>
                    <button type="button" onClick={() => onDeleteView(v.id)} className={cl.viewDeleteBtn} aria-label={t('view.deleteAriaLabel')}>×</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
