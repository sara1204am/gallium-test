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

// ─── Toolbar — prototype layout: ─────────────────────────────────────────────
//   [Search] [Filters] [Columns] [Views]  ·spacer·  [density] [view] [settings] [export] [refresh]

interface ToolbarProps<R extends Row> {
  /** Slim mode: hide columns / saved-views / density / view-mode / settings. */
  minimal?: boolean;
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
  isRefreshing: boolean;
  // settings
  showSettings: boolean;
  setShowSettings: (updater: (v: boolean) => boolean) => void;
  scrollMode: 'paginate' | 'infinite';
  setScrollMode: (m: 'paginate' | 'infinite') => void;
  summaryRow?: SummaryConfig<R> | boolean;
  summaryRowVisible: boolean;
  setSummaryRowVisible: (updater: (v: boolean) => boolean) => void;
  autoRefresh: AutoRefresh;
  setAutoRefresh: (value: AutoRefresh) => void;
  // selection mode + config persistence
  selectionMode: boolean;
  setSelectionMode: (updater: (v: boolean) => boolean) => void;
  columnFiltersEnabled: boolean;
  setColumnFiltersEnabled: (updater: (v: boolean) => boolean) => void;
  persistEnabled: boolean;
  setPersistEnabled: (next: boolean) => void;
  onResetPrefs: () => void;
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
  /** Full-dataset server export URL builder (undefined → option hidden). */
  serverExportUrl?: (format: 'csv' | 'xlsx') => string | null;
  onCopyTsv: () => void;
  // mobile overflow
  showOverflow: boolean;
  setShowOverflow: (updater: (v: boolean) => boolean) => void;
  onOpenColumnPanelMobile: () => void;
}

export function Toolbar<R extends Row>(props: ToolbarProps<R>) {
  const {
    minimal = false,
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
    isRefreshing,
    showSettings,
    setShowSettings,
    scrollMode,
    setScrollMode,
    summaryRow,
    summaryRowVisible,
    setSummaryRowVisible,
    autoRefresh,
    setAutoRefresh,
    selectionMode,
    setSelectionMode,
    columnFiltersEnabled,
    setColumnFiltersEnabled,
    persistEnabled,
    setPersistEnabled,
    onResetPrefs,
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
    serverExportUrl,
    onCopyTsv,
    showOverflow,
    setShowOverflow,
    onOpenColumnPanelMobile,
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
                  { label: t('columnsBtn'), icon: 'pi-sliders-h', fn: () => { onOpenColumnPanelMobile(); setShowOverflow(() => false); } },
                  { label: t('exportCsv'), icon: 'pi-file', fn: () => { if (exportFilename) exportToCsv(exportFilename, columns, displayedRows); setShowOverflow(() => false); } },
                  { label: t('exportXlsx'), icon: 'pi-file-excel', fn: () => { if (exportFilename) void exportToXlsx(exportFilename, columns, displayedRows); setShowOverflow(() => false); } },
                  { label: t('exportPdf'), icon: 'pi-file-pdf', fn: () => { if (exportFilename && enablePdfExport) void exportToPdf(exportFilename, columns, displayedRows); setShowOverflow(() => false); } },
                  { label: t('refresh'), icon: isRefreshing ? 'pi-refresh pi-spin' : 'pi-refresh', fn: () => { refreshList(); setShowOverflow(() => false); } },
                ].map((item) => (
                  <button key={item.label} type="button" onClick={item.fn} className={cl.menuItem}>
                    <span className={`pi ${item.icon}`} style={{ fontSize: 13, color: 'var(--g-muted)', width: 16, marginInlineEnd: 8 }} />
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
      {/* ── Left group: search · filters · columns · views ── */}
      <div className={cl.toolbarLeft}>
        <SearchBox value={search} onChange={setSearch} />

        {/* Filters button */}
        <button type="button" onClick={onOpenFilterBuilder}
          className={[cl.toolbarBtnOutlined, filterCount > 0 ? cl.toolbarBtnActive : ''].join(' ')}>
          <span className="pi pi-filter" style={{ fontSize: 12 }} />
          {t('filterBtn')}
          {filterCount > 0 && <span className={cl.badge}>{filterCount}</span>}
        </button>

        {/* Columns button */}
        {!minimal && (
          <button type="button" onClick={onOpenColumnPanel} className={cl.toolbarBtnOutlined}>
            <span className="pi pi-sliders-h" style={{ fontSize: 12 }} />
            {t('columnsBtn')}
          </button>
        )}

        {/* Saved views */}
        {!minimal && (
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
        )}

        {/* Quick filter presets */}
        {quickFilterPresets.length > 0 && (
          <fieldset className={cl.quickFilters}>
            <legend className="sr-only">{t('quickFiltersAriaLabel')}</legend>
            {quickFilterPresets.map((preset) => (
              <button key={preset.id} type="button" onClick={() => onApplyQuickFilter(preset)} className={cl.quickFilterBtn}>
                {preset.label}
              </button>
            ))}
          </fieldset>
        )}
      </div>

      {/* ── Right group: density · view · settings · export · refresh ── */}
      <div className={cl.toolbarRight}>
        {/* Group by (only when grouping is enabled) */}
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

        {/* Summary-row toggle lives in the settings menu (BrowserSettings). */}

        {!minimal && <DensityToggle density={density} setDensity={setInternalDensity} />}

        {!minimal && <ViewModeToggle viewMode={viewMode} setViewMode={setViewMode} viewModes={viewModes} kanbanGroupBy={kanbanGroupBy} />}

        {!minimal && (
          <BrowserSettings
            open={showSettings}
            setOpen={setShowSettings}
            scrollMode={scrollMode}
            setScrollMode={setScrollMode}
            summaryRowVisible={summaryRowVisible}
            setSummaryRowVisible={setSummaryRowVisible}
            hasSummaryRow={!!summaryRow}
            autoRefresh={autoRefresh}
            setAutoRefresh={setAutoRefresh}
            selectionMode={selectionMode}
            setSelectionMode={setSelectionMode}
            columnFiltersEnabled={columnFiltersEnabled}
            setColumnFiltersEnabled={setColumnFiltersEnabled}
            persistEnabled={persistEnabled}
            setPersistEnabled={setPersistEnabled}
            onResetPrefs={onResetPrefs}
          />
        )}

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
            serverExportUrl={serverExportUrl}
            onCopyTsv={onCopyTsv}
          />
        )}

        {/* Refresh — spins while a list fetch is in flight (manual or auto). */}
        <button
          type="button"
          onClick={refreshList}
          className={cl.iconBtn}
          title={t('refresh')}
          aria-label={t('refresh')}
          aria-busy={isRefreshing}
          disabled={isRefreshing}
        >
          <span className={`pi pi-refresh${isRefreshing ? ' pi-spin' : ''}`} style={{ fontSize: 13 }} />
        </button>
      </div>
    </div>
  );
}
