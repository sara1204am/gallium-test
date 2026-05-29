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
          <div className={cl.popover} style={{ minWidth: 270, right: 0, zIndex: 199 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>{t('view.savedViews')}</div>
            {views.length === 0 && (
              <p style={{ fontSize: 12, color: 'var(--color-muted)', margin: '0 0 4px' }}>{t('view.empty')}</p>
            )}
            {views.length > 0 && (
              <div className={cl.viewsList}>
                {views.map((v) => (
                  <div key={v.id} className={cl.viewItem}>
                    <button type="button" onClick={() => onApplyView(v.id)} className={cl.viewNameBtn}>{v.name}</button>
                    <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{t('view.filterCount', { count: Object.keys(v.filters ?? {}).length })}</span>
                    <button type="button" onClick={() => onDeleteView(v.id)} className={cl.viewDeleteBtn} aria-label={t('view.deleteAriaLabel')}>×</button>
                  </div>
                ))}
              </div>
            )}
            <div className={cl.viewsPanelRow} style={{ marginTop: 8 }}>
              <input type="text" placeholder={t('view.namePlaceholder')} value={viewName} onChange={(e) => setViewName(e.target.value)} className={cl.viewNameInput}
                onKeyDown={(e) => { if (e.key === 'Enter' && viewName.trim()) onSaveView(); }} />
              <button type="button" onClick={onSaveView} disabled={!viewName.trim()} className={cl.toolbarBtn}>{t('view.saveCurrent')}</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
