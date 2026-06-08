'use client';

import { useTranslations } from 'next-intl';
import type { SavedView } from '../types';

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
    <div className="g-menu-wrap">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          closeOthers();
        }}
        className="g-btn g-btn-sm g-btn-secondary"
      >
        <span className="pi pi-bookmark" style={{ fontSize: 12 }} aria-hidden="true" />
        {t('viewsBtn')}
      </button>
      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 198 }} onClick={() => setOpen(() => false)} />
          <div className="g-menu" style={{ right: 0, zIndex: 199, minWidth: 270 }} role="menu">
            <div className="g-menu-label">{t('view.savedViews')}</div>
            {views.length === 0 && (
              <p style={{ fontSize: 12.5, color: 'var(--g-subtle)', padding: '6px 10px', margin: 0 }}>
                {t('view.empty')}
              </p>
            )}
            {views.map((v) => (
              <div key={v.id} className="g-menu-item" style={{ cursor: 'default' }}>
                <span className="pi pi-bookmark-fill g-menu-ico" style={{ color: 'var(--g-primary)' }} aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => onApplyView(v.id)}
                  className="grow"
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'inherit',
                    font: 'inherit',
                    textAlign: 'start',
                    padding: 0,
                  }}
                >
                  {v.name}
                </button>
                <span style={{ fontSize: 11, color: 'var(--g-muted)' }}>
                  {t('view.filterCount', { count: Object.keys(v.filters ?? {}).length })}
                </span>
                <button
                  type="button"
                  className="g-iconbtn"
                  title={t('view.deleteAriaLabel')}
                  aria-label={t('view.deleteAriaLabel')}
                  style={{ width: 24, height: 24, flex: '0 0 24px' }}
                  onClick={() => onDeleteView(v.id)}
                >
                  <span className="pi pi-trash" style={{ fontSize: 11 }} aria-hidden="true" />
                </button>
              </div>
            ))}
            <div className="g-menu-sep" />
            <div style={{ padding: '2px 6px 4px', display: 'flex', gap: 6 }}>
              <input
                type="text"
                placeholder={t('view.namePlaceholder')}
                value={viewName}
                onChange={(e) => setViewName(e.target.value)}
                className="g-input"
                style={{ flex: 1 }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && viewName.trim()) onSaveView();
                }}
              />
              <button
                type="button"
                onClick={onSaveView}
                disabled={!viewName.trim()}
                className="g-btn g-btn-sm g-btn-primary"
              >
                {t('view.saveCurrent')}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
