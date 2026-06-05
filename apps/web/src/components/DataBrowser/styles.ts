// ─── Styles (Tailwind class strings) ─────────────────────────────────────────
// Shared class-name map for the DataBrowser module. Imported by the orchestrator
// and every extracted toolbar/table/filter/panel/view subcomponent so the visual
// language stays in one place.

export const cl: Record<string, string> = {
  root: 'flex flex-col h-full min-h-0',

  offlineBanner: 'bg-amber-100 text-amber-900 border border-amber-300 rounded-[var(--radius)] px-[14px] py-2 text-[13px] mb-2 shrink-0',
  errorBanner: 'flex items-center gap-2 bg-[color-mix(in_srgb,var(--color-danger)_8%,transparent)] border border-[color-mix(in_srgb,var(--color-danger)_25%,transparent)] rounded-[var(--radius)] px-[14px] py-2 text-[13px] text-[var(--color-danger)] mb-2 shrink-0',
  header: 'flex items-start justify-between gap-4 pb-3 shrink-0',
  title: 'm-0 text-[22px] font-semibold tracking-[-0.02em] text-[var(--color-fg)]',
  subtitle: 'm-0 mt-1 text-[13px] text-[var(--color-muted)]',
  primaryBtn: 'bg-[var(--color-primary)] text-[var(--color-primary-fg)] border-0 rounded-[var(--radius)] px-4 py-2 text-[13px] font-semibold cursor-pointer hover:opacity-90',

  toolbar: 'flex items-center gap-2 py-[10px] shrink-0 border-b border-[var(--color-border)] mb-[2px]',
  mobileToolbar: 'flex items-center gap-2 py-[8px] shrink-0',
  toolbarLeft: 'flex items-center gap-2 flex-1 min-w-0',
  searchInput: 'border border-[var(--color-border)] rounded-[var(--radius)] px-[10px] py-[7px] text-sm flex-[0_1_260px] bg-[var(--color-bg)] focus:ring-2 focus:ring-[var(--color-primary)] outline-none min-w-[140px]',
  filterChips: 'flex gap-1.5 flex-wrap items-center',
  chip: 'flex items-center gap-1 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-full px-2 py-0.5 text-xs',
  chipRemove: 'bg-transparent border-0 cursor-pointer p-0 leading-none text-[var(--color-muted)] text-sm',
  clearFilters: 'bg-transparent border-0 cursor-pointer text-xs text-[var(--color-muted)] underline p-0',
  quickFilters: 'flex items-center gap-1.5 flex-wrap border-0 p-0 m-0',
  quickFilterBtn: 'border border-[var(--color-border)] rounded-full bg-[var(--color-surface)] px-3 py-1 text-xs cursor-pointer text-[var(--color-fg)] hover:border-[var(--color-primary)]',
  filterChipsRow: 'flex gap-1.5 flex-wrap items-center py-[6px] px-[2px] shrink-0',
  toolbarRight: 'ml-auto flex gap-1.5 items-center flex-wrap',
  pageSizeSelect: 'border border-[var(--color-border)] rounded-[var(--radius)] px-2 py-[7px] text-xs bg-[var(--color-bg)] cursor-pointer',
  toggleGroup: 'flex items-center border border-[var(--color-border)] rounded-[var(--radius)] overflow-hidden',
  viewToggleGroup: 'flex border border-[var(--color-border)] rounded-[var(--radius)] overflow-hidden p-0 m-0',
  viewToggleBtn: 'bg-[var(--color-bg)] border-0 border-r border-[var(--color-border)] px-[9px] py-[5px] text-sm cursor-pointer leading-none',
  viewToggleBtnActive: 'bg-[var(--color-primary)] text-[var(--color-primary-fg)]',
  toolbarBtn: 'inline-flex items-center gap-[6px] bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[var(--radius)] px-3 py-[6px] text-[13px] cursor-pointer whitespace-nowrap text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors',
  toolbarBtnOutlined: 'inline-flex items-center gap-[5px] bg-[var(--color-bg)] border border-[var(--color-border)] rounded-[var(--radius)] px-[10px] py-[6px] text-[12px] cursor-pointer whitespace-nowrap text-[var(--color-fg)] hover:bg-[var(--color-surface)] transition-colors',
  toolbarBtnActive: '!border-[var(--color-primary)] !text-[var(--color-primary)] hover:!bg-[color-mix(in_srgb,var(--color-primary)_5%,transparent)]',
  toolbarDivider: 'w-px h-5 bg-[var(--color-border)] mx-0.5 shrink-0',
  badge: 'inline-flex items-center justify-center min-w-[16px] h-4 bg-[var(--color-primary)] text-[var(--color-primary-fg)] rounded-full text-[10px] font-bold px-[4px] leading-none',
  iconBtn: 'inline-flex items-center justify-center w-8 h-8 rounded-[var(--radius)] bg-transparent border-0 cursor-pointer text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-fg)] transition-colors',
  iconBtnActive: 'text-[var(--color-primary)] bg-[color-mix(in_srgb,var(--color-primary)_8%,transparent)]',

  settingsSection: 'flex flex-col gap-1.5',
  settingsSectionTitle: 'text-[11px] font-semibold text-[var(--color-muted)] uppercase tracking-[0.05em]',
  settingsOptions: 'flex flex-col gap-1',
  settingsOption: 'flex items-center gap-2 text-[13px] cursor-pointer',
  // z-[199] sits above the fixed click-outside backdrop (zIndex 198) so the
  // dropdown items stay clickable — the sibling popovers do the same via an
  // inline zIndex:199 override; this one had no override and the backdrop
  // intercepted every click.
  settingsDropdown: 'absolute right-0 top-full mt-1 z-[199] bg-[var(--color-bg)] border border-[var(--color-border)] rounded-[var(--radius)] shadow-[0_8px_24px_rgba(0,0,0,0.14)] py-1 min-w-[200px]',
  settingsDivider: 'h-px bg-[var(--color-border)] my-1',
  settingsMenuItem: 'flex items-center justify-between gap-3 px-[14px] py-[8px] text-[13px] cursor-pointer hover:bg-[var(--color-surface)] text-[var(--color-fg)]',

  panel: 'border border-[var(--color-border)] rounded-[var(--radius)] p-3 mb-2 bg-[var(--color-bg)] flex flex-col gap-2 shrink-0',
  panelTitle: 'text-[13px] font-semibold mb-2 text-[var(--color-fg)]',
  popoverWrap: 'relative',
  popover: 'absolute right-0 top-full mt-2 z-50 bg-[var(--color-bg)] border border-[var(--color-border)] rounded-[var(--radius)] shadow-[0_8px_32px_rgba(0,0,0,0.16)] p-3 flex flex-col gap-2 min-w-[200px]',
  columnList: 'flex flex-col gap-1',
  columnItem: 'flex items-center gap-2 cursor-pointer text-[13px]',
  columnItemLabel: 'flex-1',
  columnOrderBtns: 'inline-flex gap-1',
  pinBtn: 'bg-transparent border-0 cursor-pointer p-0 text-sm leading-none opacity-60',

  viewsPanelRow: 'flex gap-2',
  viewNameInput: 'flex-1 border border-[var(--color-border)] rounded-[var(--radius)] px-[10px] py-[5px] text-[13px]',
  viewsList: 'flex flex-col gap-1',
  viewItem: 'flex items-center gap-2',
  viewNameBtn: 'bg-transparent border-0 cursor-pointer text-[13px] text-[var(--color-primary)] underline p-0 flex-1 text-left',
  viewDeleteBtn: 'bg-transparent border-0 cursor-pointer text-[var(--color-muted)] text-sm p-0',

  filterBar: 'flex gap-3 flex-wrap py-2 border-t border-[var(--color-border)] shrink-0',
  filterField: 'flex flex-col gap-0.5',
  filterLabel: 'text-[11px] font-semibold text-[var(--color-muted)] uppercase tracking-[0.05em]',
  filterInput: 'border border-[var(--color-border)] rounded-[var(--radius)] px-2 py-1 text-[13px] min-w-[120px]',

  bulkBar: 'flex items-center gap-2.5 px-3 py-2 bg-[color-mix(in_srgb,var(--color-primary)_8%,transparent)] rounded-[var(--radius)] mb-1 shrink-0',
  bulkCount: 'text-[13px] font-semibold',
  bulkBtn: 'bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[var(--radius)] px-3 py-1 text-[13px] cursor-pointer',
  bulkBtnDanger: 'bg-[var(--color-danger)] text-white border-0 rounded-[var(--radius)] px-3 py-1 text-[13px] cursor-pointer',
  bulkClear: 'bg-transparent border-0 cursor-pointer text-[13px] text-[var(--color-muted)] ml-auto p-0',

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
  expandBtn: 'bg-transparent border-0 cursor-pointer text-[var(--color-muted)] text-[14px] leading-none',
  expandedRow: 'border-b border-[var(--color-border)] bg-[var(--color-surface)]',
  expandedCell: 'px-5 py-4',
  groupRow: 'bg-[var(--color-surface)] border-b border-[var(--color-border)]',
  groupCell: 'px-3 py-2 sticky top-[41px] z-[1] bg-[var(--color-surface)]',
  groupToggle: 'bg-transparent border-0 cursor-pointer font-semibold text-[13px] text-[var(--color-fg)]',
  groupCount: 'ml-2 rounded-full bg-[var(--color-bg)] border border-[var(--color-border)] px-2 py-0.5 text-[11px] text-[var(--color-muted)]',
  summaryRow: 'sticky bottom-0 z-[2] bg-[var(--color-surface)] border-t-2 border-[var(--color-border)] font-semibold',
  summaryCell: 'px-[14px] py-[9px] text-[13px] text-[var(--color-fg)]',

  emptyCell: 'p-0',
  errorCell: 'text-center p-4 text-[var(--color-danger)] text-[13px]',

  emptyState: 'flex flex-col items-center py-12 px-4 gap-3',
  emptyIcon: 'text-[36px] text-[var(--color-muted)] leading-none',
  emptyText: 'text-[var(--color-muted)] text-sm m-0',
  retryBtn: 'bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[var(--radius)] px-[14px] py-[6px] text-[13px] cursor-pointer',
  retryInlineBtn: 'bg-transparent border-0 text-[var(--color-primary)] underline cursor-pointer text-[13px] px-1 py-0',
  ctaBtn: 'bg-[var(--color-primary)] text-[var(--color-primary-fg)] rounded-[var(--radius)] px-4 py-2 text-sm font-medium no-underline inline-block',

  contextMenu: 'fixed bg-[var(--color-bg)] border border-[var(--color-border)] rounded-[var(--radius)] shadow-[0_4px_16px_rgba(0,0,0,0.12)] z-[9998] min-w-[160px] flex flex-col overflow-hidden py-1',

  menuBtn: 'g-rowbtn',
  menu: 'absolute right-0 top-full mt-1 bg-[var(--color-bg)] border border-[var(--color-border)] rounded-[var(--radius)] shadow-[0_4px_12px_rgba(0,0,0,0.1)] z-20 min-w-[140px] flex flex-col overflow-hidden',
  menuItem: 'bg-transparent border-0 px-[14px] py-[9px] text-[13px] cursor-pointer text-left text-[var(--color-fg)]',
  menuItemDanger: 'bg-transparent border-0 px-[14px] py-[9px] text-[13px] cursor-pointer text-left text-[var(--color-danger)]',

  editInput: 'w-full border border-[var(--color-primary)] rounded-[var(--radius)] px-2 py-[3px] text-[13px] box-border',
  editSelect: 'w-full border border-[var(--color-primary)] rounded-[var(--radius)] px-1.5 py-[3px] text-[13px] bg-[var(--color-bg)]',
  editableCell: 'cursor-text block w-full min-h-[20px] border-0 border-b border-dashed border-[var(--color-border)] bg-transparent p-0 text-left text-inherit',

  footer: 'flex items-center gap-3 py-[8px] px-[2px] flex-wrap shrink-0 border-t border-[var(--color-border)]',
  footerCount: 'text-[13px] text-[var(--color-muted)]',
  footerLoading: 'text-[13px] text-[var(--color-muted)]',
  loadMore: 'bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[var(--radius)] px-[14px] py-[5px] text-[13px] cursor-pointer',
  paginControls: 'flex items-center gap-0.5',
  paginBtn: 'inline-flex items-center justify-center w-7 h-7 border border-[var(--color-border)] rounded-[var(--radius)] bg-[var(--color-bg)] cursor-pointer text-[16px] text-[var(--color-muted)] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[var(--color-surface)]',
  paginInfo: 'px-2.5 text-[12px] text-[var(--color-muted)] min-w-[3.5rem] text-center tabular-nums',

  toastStack: 'fixed bottom-6 left-1/2 -translate-x-1/2 flex flex-col gap-2 z-[9999] pointer-events-none',
  toast: 'flex items-center gap-3 bg-[var(--color-fg)] text-[var(--color-bg)] rounded-[var(--radius)] px-4 py-[10px] shadow-[0_4px_16px_rgba(0,0,0,0.3)] min-w-[280px] pointer-events-auto',
  toastLabel: 'flex-1 text-[13px]',
  undoBtn: 'bg-white/20 border border-white/30 rounded-[var(--radius)] px-[10px] py-[3px] text-xs cursor-pointer text-inherit font-semibold',
  dismissBtn: 'bg-transparent border-0 cursor-pointer text-inherit text-base p-0 leading-none opacity-60',
  modalBackdrop: 'fixed inset-0 z-[9999] bg-black/40 flex items-center justify-center p-4 backdrop-blur-[2px]',
  modal: 'bg-[var(--color-bg)] border border-[var(--color-border)] rounded-[var(--radius)] shadow-[0_20px_60px_rgba(0,0,0,0.25)] p-4 flex flex-col gap-3 min-w-[320px]',
  modalActions: 'flex justify-end gap-2 pt-2',
};
