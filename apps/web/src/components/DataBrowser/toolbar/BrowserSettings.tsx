'use client';

import { useTranslations } from 'next-intl';

// ─── Settings cog dropdown (scroll mode + display toggles) ─────────────────────

interface BrowserSettingsProps {
  open: boolean;
  setOpen: (updater: (v: boolean) => boolean) => void;
  scrollMode: 'paginate' | 'infinite';
  setScrollMode: (m: 'paginate' | 'infinite') => void;
  summaryRowVisible: boolean;
  setSummaryRowVisible: (updater: (v: boolean) => boolean) => void;
  hasSummaryRow: boolean;
  showFooter: boolean;
  setShowFooter: (updater: (v: boolean) => boolean) => void;
  autoRefresh: boolean;
  setAutoRefresh: (updater: (v: boolean) => boolean) => void;
}

export function BrowserSettings({
  open,
  setOpen,
  scrollMode,
  setScrollMode,
  summaryRowVisible,
  setSummaryRowVisible,
  hasSummaryRow,
  showFooter,
  setShowFooter,
  autoRefresh,
  setAutoRefresh,
}: BrowserSettingsProps) {
  const t = useTranslations('dataBrowser');

  return (
    <div className="g-menu-wrap">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`g-iconbtn${open ? ' active' : ''}`}
        title={t('settings.title')}
        aria-label={t('settings.title')}
      >
        <span className="pi pi-cog" style={{ fontSize: 13 }} aria-hidden="true" />
      </button>
      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 198 }} onClick={() => setOpen(() => false)} />
          <div className="g-menu" style={{ right: 0, zIndex: 199, minWidth: 230 }} role="menu">
            <div className="g-menu-label">{t('settings.scrollMode')}</div>
            {(
              [
                ['paginate', 'pi-list', t('settings.paginate')],
                ['infinite', 'pi-arrow-down', t('settings.infinite')],
              ] as [string, string, string][]
            ).map(([mode, icon, label]) => (
              <button
                key={mode}
                type="button"
                role="menuitem"
                onClick={() => {
                  setScrollMode(mode as 'paginate' | 'infinite');
                  setOpen(() => false);
                }}
                className="g-menu-item"
              >
                <span className={`pi ${icon} g-menu-ico`} style={{ fontSize: 12 }} aria-hidden="true" />
                <span className="grow">{label}</span>
                {scrollMode === mode && <span className="pi pi-check check" aria-hidden="true" />}
              </button>
            ))}
            <div className="g-menu-sep" />
            <div className="g-menu-label">{t('settings.display')}</div>
            <button type="button" role="menuitem" onClick={() => setSummaryRowVisible((v) => !v)} className="g-menu-item">
              <span className="pi pi-chart-bar g-menu-ico" style={{ fontSize: 12 }} aria-hidden="true" />
              <span className="grow">{t('settings.summaryRow')}</span>
              {summaryRowVisible && hasSummaryRow && <span className="pi pi-check check" aria-hidden="true" />}
            </button>
            <button type="button" role="menuitem" onClick={() => setShowFooter((v) => !v)} className="g-menu-item">
              <span className="pi pi-eye g-menu-ico" style={{ fontSize: 12 }} aria-hidden="true" />
              <span className="grow">{t('settings.footerBar')}</span>
              {showFooter && <span className="pi pi-check check" aria-hidden="true" />}
            </button>
            <button type="button" role="menuitem" onClick={() => setAutoRefresh((v) => !v)} className="g-menu-item">
              <span className="pi pi-clock g-menu-ico" style={{ fontSize: 12 }} aria-hidden="true" />
              <span className="grow">{t('settings.autoRefresh')}</span>
              {autoRefresh && <span className="pi pi-check check" aria-hidden="true" />}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
