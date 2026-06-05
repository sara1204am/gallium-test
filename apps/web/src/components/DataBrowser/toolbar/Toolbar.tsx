'use client';

import { useTranslations } from 'next-intl';
import type { AutoRefresh, ColumnDef, QuickFilterPreset, Row, RowDensity, SavedView, SummaryConfig, ViewMode } from '../types';
import { cl } from '../styles';
import { exportToCsv } from '../exportCsv';
import { exportToPdf } from '../exportPdf';
import { exportToXlsx } from '../exportXlsx';
import { SearchBox } from './SearchBox';
import { ViewModeToggle } from './ViewModeToggle';
import { DensityToggle } from './DensityToggle';
import { GroupByMenu } from './GroupByMenu';
import { BrowserSettings } from './BrowserSettings';
import { ExportMenu } from './ExportMenu';
import { SavedViewsMenu } from './SavedViewsMenu';

// ─── Toolbar (desktop start/end groups + mobile overflow) ──────────────────────

interface ToolbarProps<R extends Row> {
  isMobile: boolean;
  // search
  search: string;
  setSearch: (v: string) => void;
  // filters
  filterCount: number;
  onOpenFilterBuilder: () => void;
  // columns
  onOpenColumnPanel: () => void;
  // quick filters
  quickFilterPresets: QuickFilterPreset[];
  onApplyQuickFilter: (preset: QuickFilterPreset) => void;
  // view mode
  viewMode: ViewMode;
  setViewMode: (m: ViewMode) => void;
  viewModes: ViewMode[];
  kanbanGroupBy?: string;
  // density
  density: RowDensity;
  setInternalDensity: (d: RowDensity) => void;
  // refresh
  refreshList: () => void;
  // settings
  showSettings: boolean;
  setShowSettings: (updater: (v: boolean) => boolean) => void;
  scrollMode: 'paginate' | 'infinite';
  setScrollMode: (m: 'paginate' | 'infinite') => void;
  summaryRow?: SummaryConfig<R> | boolean;
  summaryRowVisible: boolean;
  setSummaryRowVisible: (updater: (v: boolean) => boolean) => void;
  showFooter: boolean;
  setShowFooter: (updater: (v: boolean) => boolean) => void;
  autoRefresh: AutoRefresh;
  setAutoRefresh: (value: AutoRefresh) => void;
  // grouping
  enableGrouping: boolean;
  groupByOptions: Array<{ label: string; value: string }>;
  activeGroupBy: string;
  setActiveGroupBy: (v: string) => void;
  setCollapsedGroups: (v: Set<string>) => void;
  showGroupByMenu: boolean;
  setShowGroupByMenu: (updater: (v: boolean) => boolean) => void;
  // saved views
  views: SavedView[];
  viewName: string;
  setViewName: (v: string) => void;
  onSaveView: () => void;
  onApplyView: (id: string) => void;
  onDeleteView: (id: string) => void;
  showViewsPanel: boolean;
  setShowViewsPanel: (updater: (v: boolean) => boolean) => void;
  // export
  exportFilename?: string;
  columns: ColumnDef[];
  displayedRows: R[];
  selectedRows: R[];
  enablePdfExport: boolean;
  showExport: boolean;
  setShowExport: (updater: (v: boolean) => boolean) => void;
  onCopyTsv: () => void;
  // AI
  hasAi: boolean;
  showAi: boolean;
  setShowAi: (updater: (v: boolean) => boolean) => void;
  // theme
  theme: 'light' | 'dark';
  setTheme: (updater: (v: 'light' | 'dark') => 'light' | 'dark') => void;
  // mobile overflow
  showOverflow: boolean;
  setShowOverflow: (updater: (v: boolean) => boolean) => void;
  onOpenColumnPanelMobile: () => void;
  onShowAiMobile: () => void;
}

export function Toolbar<R extends Row>(props: ToolbarProps<R>) {
  const {
    isMobile,
    search,
    setSearch,
    filterCount,
    onOpenFilterBuilder,
    onOpenColumnPanel,
    quickFilterPresets,
    onApplyQuickFilter,
    viewMode,
    setViewMode,
    viewModes,
    kanbanGroupBy,
    density,
    setInternalDensity,
    refreshList,
    showSettings,
    setShowSettings,
    scrollMode,
    setScrollMode,
    summaryRow,
    summaryRowVisible,
    setSummaryRowVisible,
    showFooter,
    setShowFooter,
    autoRefresh,
    setAutoRefresh,
    enableGrouping,
    groupByOptions,
    activeGroupBy,
    setActiveGroupBy,
    setCollapsedGroups,
    showGroupByMenu,
    setShowGroupByMenu,
    views,
    viewName,
    setViewName,
    onSaveView,
    onApplyView,
    onDeleteView,
    showViewsPanel,
    setShowViewsPanel,
    exportFilename,
    columns,
    displayedRows,
    selectedRows,
    enablePdfExport,
    showExport,
    setShowExport,
    onCopyTsv,
    hasAi,
    showAi,
    setShowAi,
    theme,
    setTheme,
    showOverflow,
    setShowOverflow,
    onOpenColumnPanelMobile,
    onShowAiMobile,
  } = props;
  const t = useTranslations('dataBrowser');

  if (isMobile) {
    return (
      <div className={cl.mobileToolbar}>
        {/* Full-width search */}
        <SearchBox value={search} onChange={setSearch} mobile />
        {/* Filters badge button */}
        <button type="button" onClick={onOpenFilterBuilder}
          className={[cl.toolbarBtnOutlined, filterCount > 0 ? cl.toolbarBtnActive : ''].join(' ')}>
          <span className="pi pi-filter" style={{ fontSize: 12 }} />
          {filterCount > 0 && <span className={cl.badge}>{filterCount}</span>}
        </button>
        {/* Overflow menu */}
        <div className={cl.popoverWrap}>
          <button type="button" className={cl.toolbarBtnOutlined} onClick={() => setShowOverflow((v) => !v)}>
            <span className="pi pi-ellipsis-v" style={{ fontSize: 12 }} />
          </button>
          {showOverflow && (
            <>
              <div style={{ position: 'fixed', inset: 0, zIndex: 198 }} onClick={() => setShowOverflow(() => false)} />
              <div className={cl.popover} style={{ minWidth: 200, right: 0, zIndex: 199 }}>
                {[
                  { label: t('columnsBtn'), icon: 'pi-table', fn: () => { onOpenColumnPanelMobile(); setShowOverflow(() => false); } },
                  { label: t('aiAssistantShortcut'), icon: 'pi-sparkles', fn: () => { onShowAiMobile(); setShowOverflow(() => false); } },
                  { label: t('exportCsv'), icon: 'pi-file', fn: () => { if (exportFilename) exportToCsv(exportFilename, columns, displayedRows); setShowOverflow(() => false); } },
                  { label: t('exportXlsx'), icon: 'pi-file-excel', fn: () => { if (exportFilename) void exportToXlsx(exportFilename, columns, displayedRows); setShowOverflow(() => false); } },
                  { label: t('exportPdf'), icon: 'pi-file-pdf', fn: () => { if (exportFilename && enablePdfExport) void exportToPdf(exportFilename, columns, displayedRows); setShowOverflow(() => false); } },
                  { label: t('refresh'), icon: 'pi-refresh', fn: () => { refreshList(); setShowOverflow(() => false); } },
                  { label: t('toggleTheme'), icon: theme === 'dark' ? 'pi-sun' : 'pi-moon', fn: () => { setTheme((v) => v === 'dark' ? 'light' : 'dark'); setShowOverflow(() => false); } },
                ].map((item) => (
                  <button key={item.label} type="button" onClick={item.fn} className={cl.menuItem}>
                    <span className={`pi ${item.icon}`} style={{ fontSize: 13, color: 'var(--g-muted)', width: 16, marginRight: 8 }} />
                    {item.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={cl.toolbar}>
      {/* ── Left group ── */}
      <div className={cl.toolbarLeft}>
        {/* Search with icon */}
        <SearchBox value={search} onChange={setSearch} />

        {/* Filters button */}
        <button type="button" onClick={onOpenFilterBuilder}
          className={[cl.toolbarBtnOutlined, filterCount > 0 ? cl.toolbarBtnActive : ''].join(' ')}>
          <span className="pi pi-filter" style={{ fontSize: 12 }} />
          {t('filterBtn')}
          {filterCount > 0 && <span className={cl.badge}>{filterCount}</span>}
        </button>

        {/* Columns button */}
        <button type="button" onClick={onOpenColumnPanel}
          className={cl.toolbarBtnOutlined}>
          <span className="pi pi-table" style={{ fontSize: 12 }} />
          {t('columnsBtn')}
        </button>

        {/* Quick filter presets */}
        {quickFilterPresets.length > 0 && (
          <fieldset className={cl.quickFilters}>
            <legend className="sr-only">{t('quickFiltersAriaLabel')}</legend>
            {quickFilterPresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyQuickFilter(preset)}
                className={cl.quickFilterBtn}
              >
                {preset.label}
              </button>
            ))}
          </fieldset>
        )}

        {/* Divider */}
        <span className={cl.toolbarDivider} />

        {/* View mode toggle */}
        <ViewModeToggle viewMode={viewMode} setViewMode={setViewMode} viewModes={viewModes} kanbanGroupBy={kanbanGroupBy} />

        {/* Density toggle */}
        <DensityToggle density={density} setDensity={setInternalDensity} />

        {/* Refresh button */}
        <button type="button" onClick={refreshList} className={cl.iconBtn} title={t('refresh')} aria-label={t('refresh')}>
          <span className="pi pi-refresh" style={{ fontSize: 13 }} />
        </button>

        {/* Settings cog dropdown */}
        <BrowserSettings
          open={showSettings}
          setOpen={setShowSettings}
          scrollMode={scrollMode}
          setScrollMode={setScrollMode}
          summaryRowVisible={summaryRowVisible}
          setSummaryRowVisible={setSummaryRowVisible}
          hasSummaryRow={!!summaryRow}
          showFooter={showFooter}
          setShowFooter={setShowFooter}
          autoRefresh={autoRefresh}
          setAutoRefresh={setAutoRefresh}
        />
      </div>

      {/* ── Right group ── */}
      <div className={cl.toolbarRight}>
        {/* Group by dropdown */}
        {enableGrouping && groupByOptions.length > 0 && (
          <GroupByMenu
            groupByOptions={groupByOptions}
            activeGroupBy={activeGroupBy}
            setActiveGroupBy={setActiveGroupBy}
            setCollapsedGroups={setCollapsedGroups}
            open={showGroupByMenu}
            setOpen={setShowGroupByMenu}
            closeOthers={() => { setShowExport(() => false); setShowViewsPanel(() => false); }}
          />
        )}

        {/* Summary toggle Σ */}
        {summaryRow !== undefined && (
          <button type="button" onClick={() => setSummaryRowVisible((v) => !v)}
            className={cl.iconBtn}
            style={{ color: summaryRowVisible ? 'var(--g-primary)' : 'var(--g-muted)', fontWeight: 600, fontSize: 16 }}
            title={t('settings.summaryRow')}>
            Σ
          </button>
        )}

        {/* Divider (only if grouping or summary present) */}
        {(enableGrouping || summaryRow !== undefined) && <span className={cl.toolbarDivider} />}

        {/* Saved views */}
        <SavedViewsMenu
          views={views}
          viewName={viewName}
          setViewName={setViewName}
          onSaveView={onSaveView}
          onApplyView={onApplyView}
          onDeleteView={onDeleteView}
          open={showViewsPanel}
          setOpen={setShowViewsPanel}
          closeOthers={() => { setShowExport(() => false); setShowGroupByMenu(() => false); }}
        />

        {/* Export dropdown */}
        {exportFilename && (
          <ExportMenu
            exportFilename={exportFilename}
            columns={columns}
            displayedRows={displayedRows}
            selectedRows={selectedRows}
            enablePdfExport={enablePdfExport}
            open={showExport}
            setOpen={setShowExport}
            closeOthers={() => { setShowViewsPanel(() => false); setShowGroupByMenu(() => false); }}
            onCopyTsv={onCopyTsv}
          />
        )}

        {/* AI button */}
        {hasAi && (
          <button type="button"
            onClick={() => setShowAi((v) => !v)}
            className={[cl.toolbarBtnOutlined, showAi ? cl.toolbarBtnActive : ''].join(' ')}
            title={t('aiAssistantShortcut')}>
            <span className="pi pi-sparkles" style={{ fontSize: 12 }} />
            AI
            <kbd style={{ background: 'var(--g-surface-2)', border: '1px solid var(--g-border)', borderRadius: 3, padding: '0px 4px', fontSize: 9, marginLeft: 4 }}>⌘K</kbd>
          </button>
        )}

        {/* Divider */}
        <span className={cl.toolbarDivider} />

        {/* Footer toggle */}
        <button type="button" onClick={() => setShowFooter((v) => !v)}
          className={cl.iconBtn}
          title={showFooter ? t('hideFooter') : t('showFooter')}
          aria-label={showFooter ? t('hideFooter') : t('showFooter')}>
          <span className={`pi ${showFooter ? 'pi-chevron-down' : 'pi-chevron-up'}`} style={{ fontSize: 12 }} />
        </button>

        {/* Theme toggle */}
        <button type="button" onClick={() => setTheme((v) => v === 'dark' ? 'light' : 'dark')}
          className={cl.iconBtn}
          title={t('toggleTheme')}
          aria-label={t('toggleTheme')}>
          <span className={`pi ${theme === 'dark' ? 'pi-sun' : 'pi-moon'}`} style={{ fontSize: 12 }} />
        </button>
      </div>
    </div>
  );
}
