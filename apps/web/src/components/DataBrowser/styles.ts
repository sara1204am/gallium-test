// ─── Styles (Tailwind class strings) ─────────────────────────────────────────
// Shared class-name map for the DataBrowser module. Imported by the orchestrator
// and every extracted toolbar/table/filter/panel/view subcomponent so the visual
// language stays in one place.

export const cl: Record<string, string> = {
  root: 'flex flex-col h-full min-h-0',

  offlineBanner: 'mb-2 shrink-0',
  errorBanner: 'mb-2 shrink-0',
  header: 'flex items-start justify-between gap-4 pb-3 shrink-0',
  title: 'm-0 text-[22px] font-semibold tracking-[-0.02em] text-[var(--g-text)]',
  subtitle: 'm-0 mt-1 text-[13px] text-[var(--g-muted)]',
  primaryBtn: 'g-btn g-btn-primary',

  toolbar: 'g-toolbar shrink-0',
  mobileToolbar: 'g-toolbar shrink-0',
  toolbarLeft: 'flex items-center gap-2 flex-1 min-w-0',
  searchInput: 'g-input g-input-search flex-[0_1_260px] min-w-[140px]',
  filterChips: 'flex gap-1.5 flex-wrap items-center',
  chip: 'flex items-center gap-1 bg-[var(--g-surface-2)] border border-[var(--g-border)] rounded-full px-2 py-0.5 text-xs',
  chipRemove: 'bg-transparent border-0 cursor-pointer p-0 leading-none text-[var(--g-muted)] text-sm',
  clearFilters: 'bg-transparent border-0 cursor-pointer text-xs text-[var(--g-muted)] underline p-0',
  quickFilters: 'flex items-center gap-1.5 flex-wrap border-0 p-0 m-0',
  quickFilterBtn: 'border border-[var(--g-border)] rounded-full bg-[var(--g-surface)] px-3 py-1 text-xs cursor-pointer text-[var(--g-text)] hover:border-[var(--g-primary)]',
  filterChipsRow: 'flex gap-1.5 flex-wrap items-center py-[6px] px-[2px] shrink-0',
  toolbarRight: 'ml-auto flex gap-2 items-center flex-wrap',
  pageSizeSelect: 'g-select',
  toggleGroup: 'g-segment',
  viewToggleGroup: 'g-segment',
  viewToggleBtn: '',
  viewToggleBtnActive: 'active',
  toolbarBtn: 'g-btn g-btn-secondary',
  toolbarBtnOutlined: 'g-btn g-btn-secondary',
  toolbarBtnActive: '!bg-[var(--g-primary)] !text-[var(--g-on-primary)] !border-[var(--g-primary)]',
  toolbarDivider: 'w-px h-5 bg-[var(--g-border)] mx-0.5 shrink-0',
  badge: 'inline-flex items-center justify-center min-w-[16px] h-4 bg-[var(--g-primary)] text-[var(--g-on-primary)] rounded-full text-[10px] font-bold px-[4px] leading-none',
  iconBtn: 'g-iconbtn',
  iconBtnActive: 'active',

  settingsSection: 'flex flex-col gap-1.5',
  settingsSectionTitle: 'text-[11px] font-semibold text-[var(--g-muted)] uppercase tracking-[0.05em]',
  settingsOptions: 'flex flex-col gap-1',
  settingsOption: 'flex items-center gap-2 text-[13px] cursor-pointer',
  // z-[199] sits above the fixed click-outside backdrop (zIndex 198) so the
  // dropdown items stay clickable — the sibling popovers do the same via an
  // inline zIndex:199 override; this one had no override and the backdrop
  // intercepted every click.
  settingsDropdown: 'g-menu !absolute right-0 top-full mt-1 z-[199] min-w-[200px]',
  settingsDivider: 'g-menu-sep',
  settingsMenuItem: 'g-menu-item justify-between',

  panel: 'border border-[var(--g-border)] rounded-[var(--g-radius)] p-3 mb-2 bg-[var(--g-surface)] flex flex-col gap-2 shrink-0',
  panelTitle: 'text-[13px] font-semibold mb-2 text-[var(--g-text)]',
  popoverWrap: 'relative',
  popover: 'g-popover !right-0 !left-auto !top-full mt-2 min-w-[200px]',
  columnList: 'flex flex-col gap-1',
  columnItem: 'flex items-center gap-2 cursor-pointer text-[13px]',
  columnItemLabel: 'flex-1',
  columnOrderBtns: 'inline-flex gap-1',
  pinBtn: 'bg-transparent border-0 cursor-pointer p-0 text-sm leading-none opacity-60',

  viewsPanelRow: 'flex gap-2',
  viewNameInput: 'g-input flex-1',
  viewsList: 'flex flex-col gap-1',
  viewItem: 'flex items-center gap-2',
  viewNameBtn: 'bg-transparent border-0 cursor-pointer text-[13px] text-[var(--g-primary)] underline p-0 flex-1 text-left',
  viewDeleteBtn: 'bg-transparent border-0 cursor-pointer text-[var(--g-muted)] text-sm p-0',

  filterBar: 'flex gap-3 flex-wrap py-2 border-t border-[var(--g-border)] shrink-0',
  filterField: 'flex flex-col gap-0.5',
  filterLabel: 'text-[11px] font-semibold text-[var(--g-muted)] uppercase tracking-[0.05em]',
  filterInput: 'g-input min-w-[120px]',

  bulkBar: 'g-bulkbar',
  bulkCount: 'count',
  bulkBtn: '',
  bulkBtnDanger: 'danger',
  bulkClear: 'clear',

  // Re-skin: the .g-table / .g-table-wrap classes own header/cell/row/hover/
  // selected styling, so the per-cell classes are mostly blanked and gallium
  // takes over. Density stays as a Tailwind padding override on top of .g-table.
  tableWrap: 'g-table-wrap flex-1 min-h-0 relative overflow-auto',
  table: 'g-table w-full',
  table_compact: '[&_td]:py-[4px] [&_th]:py-[6px]',
  table_normal: '[&_td]:py-[9px] [&_th]:py-[9px]',
  table_comfortable: '[&_td]:py-[14px] [&_th]:py-[12px]',
  thCheck: 'relative w-11',
  th: 'relative',
  thInner: 'th-inner',
  resizeHandle: 'absolute top-0 right-0 h-full w-2 cursor-col-resize bg-transparent border-0 p-0 hover:bg-[color-mix(in_srgb,var(--g-primary)_20%,transparent)]',
  sortArrow: 'g-th-sort',
  tr: '',
  trSelected: 'selected',
  tdCheck: '',
  td: '',
  tdAction: 'text-right',
  expandBtn: 'bg-transparent border-0 cursor-pointer text-[var(--g-muted)] text-[14px] leading-none',
  expandedRow: 'border-b border-[var(--g-border)] bg-[var(--g-surface-2)]',
  expandedCell: 'px-5 py-4',
  groupRow: 'bg-[var(--g-surface-2)] border-b border-[var(--g-border)]',
  groupCell: 'px-3 py-2 sticky top-[41px] z-[1] bg-[var(--g-surface-2)]',
  groupToggle: 'bg-transparent border-0 cursor-pointer font-semibold text-[13px] text-[var(--g-text)]',
  groupCount: 'ml-2 rounded-full bg-[var(--g-surface)] border border-[var(--g-border)] px-2 py-0.5 text-[11px] text-[var(--g-muted)]',
  summaryRow: 'sticky bottom-0 z-[2] bg-[var(--g-surface-2)] border-t-2 border-[var(--g-border)] font-semibold',
  summaryCell: 'px-[14px] py-[9px] text-[13px] text-[var(--g-text)]',

  emptyCell: 'p-0',
  errorCell: 'text-center p-4 text-[var(--g-danger)] text-[13px]',

  emptyState: 'g-empty',
  emptyIcon: 'g-empty-ico',
  emptyText: 'g-empty-sub',
  retryBtn: 'g-btn g-btn-secondary g-btn-sm',
  retryInlineBtn: 'bg-transparent border-0 text-[var(--g-primary)] underline cursor-pointer text-[13px] px-1 py-0',
  ctaBtn: 'g-btn g-btn-primary no-underline',

  contextMenu: 'g-menu !fixed z-[9998] min-w-[160px]',

  menuBtn: 'g-rowbtn',
  menu: 'g-menu !right-0 !left-auto !top-full mt-1 min-w-[140px]',
  menuItem: 'g-menu-item',
  menuItemDanger: 'g-menu-item danger',

  editInput: 'g-input w-full !px-2 !py-[3px] text-[13px] box-border',
  editSelect: 'g-select w-full !px-1.5 !py-[3px] text-[13px]',
  editableCell: 'cursor-text block w-full min-h-[20px] border-0 border-b border-dashed border-[var(--g-border)] bg-transparent p-0 text-left text-inherit',

  footer: 'g-paginate !justify-start flex-wrap shrink-0',
  footerCount: 'text-[13px] text-[var(--g-muted)]',
  footerLoading: 'text-[13px] text-[var(--g-muted)]',
  loadMore: 'g-btn g-btn-secondary g-btn-sm',
  paginControls: 'flex items-center gap-0.5',
  paginBtn: 'g-iconbtn',
  paginInfo: 'px-2.5 text-[12px] text-[var(--g-muted)] min-w-[3.5rem] text-center tabular-nums',

  toastStack: 'fixed bottom-6 left-1/2 -translate-x-1/2 flex flex-col gap-2 z-[9999] pointer-events-none',
  toast: 'flex items-center gap-3 bg-[var(--g-text)] text-[var(--g-surface)] rounded-[var(--g-radius)] px-4 py-[10px] shadow-[var(--g-shadow-lg)] min-w-[280px] pointer-events-auto',
  toastLabel: 'flex-1 text-[13px]',
  undoBtn: 'bg-white/20 border border-white/30 rounded-[var(--g-radius)] px-[10px] py-[3px] text-xs cursor-pointer text-inherit font-semibold',
  dismissBtn: 'bg-transparent border-0 cursor-pointer text-inherit text-base p-0 leading-none opacity-60',
  modalBackdrop: 'fixed inset-0 z-[9999] bg-black/40 flex items-center justify-center p-4 backdrop-blur-[2px]',
  modal: 'bg-[var(--g-surface)] border border-[var(--g-border)] rounded-[var(--g-radius-lg)] shadow-[var(--g-shadow-lg)] p-4 flex flex-col gap-3 min-w-[320px]',
  modalActions: 'flex justify-end gap-2 pt-2',
};
