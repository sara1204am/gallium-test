'use client';

import { useTranslations } from 'next-intl';
import { cl } from '../styles';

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
    <div className={cl.popoverWrap}>
      <button type="button" onClick={() => setOpen((v) => !v)}
        className={[cl.iconBtn, open ? cl.iconBtnActive : ''].join(' ')}
        title={t('settings.title')} aria-label={t('settings.title')}>
        <span className="pi pi-cog" style={{ fontSize: 13 }} />
      </button>
      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 198 }} onClick={() => setOpen(() => false)} />
          <div className={cl.settingsDropdown}>
            <div className={cl.settingsSectionTitle}>{t('settings.scrollMode')}</div>
            {([['paginate', 'pi-list', t('settings.paginate')], ['infinite', 'pi-arrow-down', t('settings.infinite')]] as [string, string, string][]).map(([mode, icon, label]) => (
              <button key={mode} type="button"
                onClick={() => { setScrollMode(mode as 'paginate' | 'infinite'); setOpen(() => false); }}
                className={cl.settingsMenuItem}>
                <span className={`pi ${icon}`} style={{ fontSize: 12, color: 'var(--color-muted)', width: 16 }} />
                {label}
                {scrollMode === mode && <span className="pi pi-check" style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--color-primary)' }} />}
              </button>
            ))}
            <div className={cl.settingsDivider} />
            <div className={cl.settingsSectionTitle}>{t('settings.display')}</div>
            <button type="button" onClick={() => setSummaryRowVisible((v) => !v)} className={cl.settingsMenuItem}>
              <span className="pi pi-chart-bar" style={{ fontSize: 12, color: 'var(--color-muted)', width: 16 }} />
              {t('settings.summaryRow')}
              {summaryRowVisible && hasSummaryRow && <span className="pi pi-check" style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--color-primary)' }} />}
            </button>
            <button type="button" onClick={() => setShowFooter((v) => !v)} className={cl.settingsMenuItem}>
              <span className="pi pi-eye" style={{ fontSize: 12, color: 'var(--color-muted)', width: 16 }} />
              {t('settings.footerBar')}
              {showFooter && <span className="pi pi-check" style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--color-primary)' }} />}
            </button>
            <button type="button" onClick={() => setAutoRefresh((v) => !v)} className={cl.settingsMenuItem}>
              <span className="pi pi-clock" style={{ fontSize: 12, color: 'var(--color-muted)', width: 16 }} />
              {t('settings.autoRefresh')}
              {autoRefresh && <span className="pi pi-check" style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--color-primary)' }} />}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
