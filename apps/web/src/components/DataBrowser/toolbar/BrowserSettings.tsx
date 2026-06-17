'use client';

import { useTranslations } from 'next-intl';
import type { AutoRefresh } from '../types';

// ─── Settings cog dropdown (scroll mode + display toggles) ─────────────────────

interface BrowserSettingsProps {
  open: boolean;
  setOpen: (updater: (v: boolean) => boolean) => void;
  scrollMode: 'paginate' | 'infinite';
  setScrollMode: (m: 'paginate' | 'infinite') => void;
  summaryRowVisible: boolean;
  setSummaryRowVisible: (updater: (v: boolean) => boolean) => void;
  hasSummaryRow: boolean;
  autoRefresh: AutoRefresh;
  setAutoRefresh: (value: AutoRefresh) => void;
  selectionMode: boolean;
  setSelectionMode: (updater: (v: boolean) => boolean) => void;
  columnFiltersEnabled: boolean;
  setColumnFiltersEnabled: (updater: (v: boolean) => boolean) => void;
  persistEnabled: boolean;
  setPersistEnabled: (next: boolean) => void;
  onResetPrefs: () => void;
}

const AUTO_REFRESH_VALUES: AutoRefresh[] = ['off', '1m', '5m', '15m'];

export function BrowserSettings({
  open,
  setOpen,
  scrollMode,
  setScrollMode,
  summaryRowVisible,
  setSummaryRowVisible,
  hasSummaryRow,
  autoRefresh,
  setAutoRefresh,
  selectionMode,
  setSelectionMode,
  columnFiltersEnabled,
  setColumnFiltersEnabled,
  persistEnabled,
  setPersistEnabled,
  onResetPrefs,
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
            {hasSummaryRow && (
              <>
                <div className="g-menu-sep" />
                <div className="g-menu-label">{t('settings.display')}</div>
                <button type="button" role="menuitem" onClick={() => setSummaryRowVisible((v) => !v)} className="g-menu-item">
                  <span className="pi pi-chart-bar g-menu-ico" style={{ fontSize: 12 }} aria-hidden="true" />
                  <span className="grow">{t('settings.summaryRow')}</span>
                  {summaryRowVisible && <span className="pi pi-check check" aria-hidden="true" />}
                </button>
              </>
            )}
            <div className="g-menu-sep" />
            <div className="g-menu-label">{t('settings.autoRefresh')}</div>
            {AUTO_REFRESH_VALUES.map((value) => (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={autoRefresh === value}
                onClick={() => setAutoRefresh(value)}
                className="g-menu-item"
              >
                <span
                  className={`pi ${autoRefresh === value ? 'pi-circle-fill' : 'pi-circle'} g-menu-ico`}
                  style={{ fontSize: 10, color: autoRefresh === value ? 'var(--g-primary)' : 'var(--g-subtle)' }}
                  aria-hidden="true"
                />
                <span className="grow">{t(`settings.autoRefreshOption.${value}`)}</span>
              </button>
            ))}

            <div className="g-menu-sep" />
            <div className="g-menu-label">{t('settings.behavior')}</div>
            <button type="button" role="menuitem" onClick={() => setSelectionMode((v) => !v)} className="g-menu-item">
              <span className="pi pi-check-square g-menu-ico" style={{ fontSize: 12 }} aria-hidden="true" />
              <span className="grow">{t('settings.selectionMode')}</span>
              {selectionMode && <span className="pi pi-check check" aria-hidden="true" />}
            </button>
            <button type="button" role="menuitem" onClick={() => setColumnFiltersEnabled((v) => !v)} className="g-menu-item">
              <span className="pi pi-filter g-menu-ico" style={{ fontSize: 12 }} aria-hidden="true" />
              <span className="grow">{t('settings.columnFilters')}</span>
              {columnFiltersEnabled && <span className="pi pi-check check" aria-hidden="true" />}
            </button>
            <button type="button" role="menuitem" onClick={() => setPersistEnabled(!persistEnabled)} className="g-menu-item">
              <span className="pi pi-save g-menu-ico" style={{ fontSize: 12 }} aria-hidden="true" />
              <span className="grow">{t('settings.persist')}</span>
              {persistEnabled && <span className="pi pi-check check" aria-hidden="true" />}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { onResetPrefs(); setOpen(() => false); }}
              className="g-menu-item"
            >
              <span className="pi pi-refresh g-menu-ico" style={{ fontSize: 12 }} aria-hidden="true" />
              <span className="grow">{t('settings.resetPrefs')}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
