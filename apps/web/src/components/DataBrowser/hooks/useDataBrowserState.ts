'use client';

import { type Dispatch, type RefObject, type SetStateAction, useRef, useState } from 'react';
import type { AutoRefresh, BrowserColumn, FilterGroup, Row, RowDensity, ViewMode } from '../types';

// ─── DataBrowser local UI state ────────────────────────────────────────────────
// Holds every useState/useRef for the browser's UI (selection, overlays,
// editing, view options). The data-fetching wiring (useInfiniteQuery), the
// URL-sync effect, and the derived-row composition stay in DataBrowser.tsx.

interface UseDataBrowserStateArgs<R extends Row> {
  initialColumns: BrowserColumn<R>[];
  defaultRowDensity: RowDensity;
  pageSizes: number[];
  viewModes: ViewMode[];
  groupBy?: string;
}

export interface DataBrowserState<R extends Row> {
  columns: BrowserColumn<R>[];
  setColumns: Dispatch<SetStateAction<BrowserColumn<R>[]>>;
  sort: { field: string; dir: 'asc' | 'desc' } | undefined;
  setSort: Dispatch<SetStateAction<{ field: string; dir: 'asc' | 'desc' } | undefined>>;
  filters: Record<string, unknown>;
  setFilters: Dispatch<SetStateAction<Record<string, unknown>>>;
  filterGroups: FilterGroup[];
  setFilterGroups: Dispatch<SetStateAction<FilterGroup[]>>;
  /** Working copy edited inside the FilterBuilder modal; committed to filterGroups on Apply. */
  draftFilterGroups: FilterGroup[];
  setDraftFilterGroups: Dispatch<SetStateAction<FilterGroup[]>>;
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  debouncedSearch: string;
  setDebouncedSearch: Dispatch<SetStateAction<string>>;
  selected: Set<string>;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
  pageSize: number;
  setPageSize: Dispatch<SetStateAction<number>>;
  openMenu: { id: string; x: number; y: number } | null;
  setOpenMenu: Dispatch<SetStateAction<{ id: string; x: number; y: number } | null>>;
  contextMenu: { x: number; y: number; row: R } | null;
  setContextMenu: Dispatch<SetStateAction<{ x: number; y: number; row: R } | null>>;
  showViewsPanel: boolean;
  setShowViewsPanel: Dispatch<SetStateAction<boolean>>;
  showColumnPanel: boolean;
  setShowColumnPanel: Dispatch<SetStateAction<boolean>>;
  showFilterBuilder: boolean;
  setShowFilterBuilder: Dispatch<SetStateAction<boolean>>;
  viewName: string;
  setViewName: Dispatch<SetStateAction<string>>;
  viewMode: ViewMode;
  setViewMode: Dispatch<SetStateAction<ViewMode>>;
  editingCell: { rowId: string; field: string } | null;
  setEditingCell: Dispatch<SetStateAction<{ rowId: string; field: string } | null>>;
  editValue: string;
  setEditValue: Dispatch<SetStateAction<string>>;
  isMobile: boolean;
  setIsMobile: Dispatch<SetStateAction<boolean>>;
  isRtl: boolean;
  setIsRtl: Dispatch<SetStateAction<boolean>>;
  showSettings: boolean;
  setShowSettings: Dispatch<SetStateAction<boolean>>;
  scrollMode: 'paginate' | 'infinite';
  setScrollMode: Dispatch<SetStateAction<'paginate' | 'infinite'>>;
  currentPage: number;
  setCurrentPage: Dispatch<SetStateAction<number>>;
  internalDensity: RowDensity;
  setInternalDensity: Dispatch<SetStateAction<RowDensity>>;
  expandedRows: Set<string>;
  setExpandedRows: Dispatch<SetStateAction<Set<string>>>;
  activeGroupBy: string;
  setActiveGroupBy: Dispatch<SetStateAction<string>>;
  collapsedGroups: Set<string>;
  setCollapsedGroups: Dispatch<SetStateAction<Set<string>>>;
  showBulkEdit: boolean;
  setShowBulkEdit: Dispatch<SetStateAction<boolean>>;
  bulkEditField: string;
  setBulkEditField: Dispatch<SetStateAction<string>>;
  bulkEditValue: string;
  setBulkEditValue: Dispatch<SetStateAction<string>>;
  showOverflow: boolean;
  setShowOverflow: Dispatch<SetStateAction<boolean>>;
  showExport: boolean;
  setShowExport: Dispatch<SetStateAction<boolean>>;
  showGroupByMenu: boolean;
  setShowGroupByMenu: Dispatch<SetStateAction<boolean>>;
  autoRefresh: AutoRefresh;
  setAutoRefresh: Dispatch<SetStateAction<AutoRefresh>>;
  summaryRowVisible: boolean;
  setSummaryRowVisible: Dispatch<SetStateAction<boolean>>;
  /** When false the row-selection UI (checkboxes + bulk bar) is hidden entirely. */
  selectionMode: boolean;
  setSelectionMode: Dispatch<SetStateAction<boolean>>;
  /** When false the per-column filter controls are hidden and ignored. */
  columnFiltersEnabled: boolean;
  setColumnFiltersEnabled: Dispatch<SetStateAction<boolean>>;
  menuRef: RefObject<HTMLDivElement | null>;
  contextMenuRef: RefObject<HTMLDivElement | null>;
  searchDebounceRef: RefObject<ReturnType<typeof setTimeout> | null>;
}

export function useDataBrowserState<R extends Row>({
  initialColumns,
  defaultRowDensity,
  pageSizes,
  viewModes,
  groupBy,
}: UseDataBrowserStateArgs<R>): DataBrowserState<R> {
  const [columns, setColumns] = useState<BrowserColumn<R>[]>(initialColumns);
  // URL-derived state starts empty so SSR and the first client render produce
  // identical HTML. readUrl() is applied post-mount by the effect in DataBrowser.
  const [sort, setSort] = useState<{ field: string; dir: 'asc' | 'desc' } | undefined>(undefined);
  const [filters, setFilters] = useState<Record<string, unknown>>({});
  const [filterGroups, setFilterGroups] = useState<FilterGroup[]>([]);
  const [draftFilterGroups, setDraftFilterGroups] = useState<FilterGroup[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pageSize, setPageSize] = useState(pageSizes[0] ?? 25);
  const [openMenu, setOpenMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; row: R } | null>(null);
  const [showViewsPanel, setShowViewsPanel] = useState(false);
  const [showColumnPanel, setShowColumnPanel] = useState(false);
  const [showFilterBuilder, setShowFilterBuilder] = useState(false);
  const [viewName, setViewName] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>(viewModes[0] ?? 'table');
  const [editingCell, setEditingCell] = useState<{ rowId: string; field: string } | null>(null);
  const [editValue, setEditValue] = useState('');
  const [isMobile, setIsMobile] = useState(false);
  const [isRtl, setIsRtl] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [scrollMode, setScrollMode] = useState<'paginate' | 'infinite'>('infinite');
  const [currentPage, setCurrentPage] = useState(0);
  const [internalDensity, setInternalDensity] = useState<RowDensity>(defaultRowDensity);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [activeGroupBy, setActiveGroupBy] = useState(groupBy ?? '');
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [showBulkEdit, setShowBulkEdit] = useState(false);
  const [bulkEditField, setBulkEditField] = useState('');
  const [bulkEditValue, setBulkEditValue] = useState('');

  const [showOverflow, setShowOverflow] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showGroupByMenu, setShowGroupByMenu] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState<AutoRefresh>('off');
  const [summaryRowVisible, setSummaryRowVisible] = useState(true);
  // Bulk selection is opt-in: hidden by default so a stray row click never shows
  // the "(N) selected" bar. A "Selection mode" toggle in settings turns it on.
  const [selectionMode, setSelectionMode] = useState(false);
  // Per-column filter controls are shown by default; toggled from settings.
  const [columnFiltersEnabled, setColumnFiltersEnabled] = useState(true);

  const menuRef = useRef<HTMLDivElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  return {
    columns, setColumns,
    sort, setSort,
    filters, setFilters,
    filterGroups, setFilterGroups,
    draftFilterGroups, setDraftFilterGroups,
    search, setSearch,
    debouncedSearch, setDebouncedSearch,
    selected, setSelected,
    pageSize, setPageSize,
    openMenu, setOpenMenu,
    contextMenu, setContextMenu,
    showViewsPanel, setShowViewsPanel,
    showColumnPanel, setShowColumnPanel,
    showFilterBuilder, setShowFilterBuilder,
    viewName, setViewName,
    viewMode, setViewMode,
    editingCell, setEditingCell,
    editValue, setEditValue,
    isMobile, setIsMobile,
    isRtl, setIsRtl,
    showSettings, setShowSettings,
    scrollMode, setScrollMode,
    currentPage, setCurrentPage,
    internalDensity, setInternalDensity,
    expandedRows, setExpandedRows,
    activeGroupBy, setActiveGroupBy,
    collapsedGroups, setCollapsedGroups,
    showBulkEdit, setShowBulkEdit,
    bulkEditField, setBulkEditField,
    bulkEditValue, setBulkEditValue,
    showOverflow, setShowOverflow,
    showExport, setShowExport,
    showGroupByMenu, setShowGroupByMenu,
    autoRefresh, setAutoRefresh,
    summaryRowVisible, setSummaryRowVisible,
    selectionMode, setSelectionMode,
    columnFiltersEnabled, setColumnFiltersEnabled,
    menuRef, contextMenuRef, searchDebounceRef,
  };
}
