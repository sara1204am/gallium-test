// `useLibraryStore` — UI-only state for the redesigned Library module.
//
// Scope (per the redesign plan): this store owns transient *UI* state only —
// row selection, table/grid view (persisted to `localStorage`), and the
// store-driven modal overlays (add / edit / delete / detail) plus the
// detail prev/next navigation index.
//
// What it deliberately does NOT own: filters, sort, search and the sidebar
// toggle. Those live in URL params (matches the existing list-page pattern),
// so they are intentionally absent here. Resource *data* is served by
// TanStack Query, not this store.
import { create } from 'zustand';
import type { LibraryItem } from '@/lib/api/library';

export type LibraryView = 'table' | 'grid';

/** `localStorage` key for the persisted table/grid view preference. */
const VIEW_STORAGE_KEY = 'library:view';

/** SSR-safe read of the persisted view; defaults to `'table'`. */
function readInitialView(): LibraryView {
  if (typeof window === 'undefined') return 'table';
  try {
    const stored = window.localStorage.getItem(VIEW_STORAGE_KEY);
    return stored === 'grid' || stored === 'table' ? stored : 'table';
  } catch {
    return 'table';
  }
}

/** SSR-safe write of the view preference; failures are swallowed (private mode, quota). */
function persistView(view: LibraryView): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VIEW_STORAGE_KEY, view);
  } catch {
    /* ignore storage failures */
  }
}

interface LibraryStore {
  // ── Selection ──────────────────────────────────────────────────────────
  /** Set of selected resource ids (drives the floating BulkActionBar). */
  selectedIds: Set<string>;
  /** Toggle a single id in/out of the selection. */
  toggleSelect: (id: string) => void;
  /** Replace the selection with exactly these ids (header "select all"). */
  selectAll: (ids: string[]) => void;
  /** Empty the selection. */
  clearSelection: () => void;

  // ── View ───────────────────────────────────────────────────────────────
  /** Current list rendering mode; initialized from + persisted to `localStorage`. */
  view: LibraryView;
  setView: (view: LibraryView) => void;

  // ── Modal targets ────────────────────────────────────────────────────────
  /** Resource shown in the detail View modal (null = closed). */
  detailResource: LibraryItem | null;
  setDetailResource: (resource: LibraryItem | null) => void;

  /** Whether the 2-step Add Resource modal is open. */
  showAddModal: boolean;
  setShowAddModal: (open: boolean) => void;

  /** Resource being edited (null = closed). */
  editTarget: LibraryItem | null;
  setEditTarget: (resource: LibraryItem | null) => void;

  /** Resource queued for deletion confirm (null = closed). */
  deleteTarget: LibraryItem | null;
  setDeleteTarget: (resource: LibraryItem | null) => void;

  // ── Detail prev/next navigation ──────────────────────────────────────────
  // The detail modal needs prev/next across the in-memory list plus an
  // "N of M" counter. The caller supplies the ordered id list; the store
  // tracks the current index and exposes guards/movers.
  /** Ordered ids of the currently visible list (set when opening the detail modal). */
  detailOrder: string[];
  /** Zero-based index of `detailResource` within `detailOrder` (-1 = none). */
  detailIndex: number;
  /**
   * Open the detail modal for `resource`, recording the ordered id list it
   * belongs to so prev/next can navigate it.
   */
  openDetail: (resource: LibraryItem, order: string[]) => void;
  /** True when there is a previous resource to navigate to. */
  hasPrevDetail: () => boolean;
  /** True when there is a next resource to navigate to. */
  hasNextDetail: () => boolean;
  /**
   * Step the detail index by ±1, returning the id now in focus (or null when
   * the move is out of bounds). The caller resolves the id → `LibraryItem`
   * and calls `setDetailResource` with the fresh object (data lives in Query).
   */
  stepDetail: (delta: 1 | -1) => string | null;
}

export const useLibraryStore = create<LibraryStore>()((set, get) => ({
  // ── Selection ──────────────────────────────────────────────────────────
  selectedIds: new Set<string>(),
  toggleSelect: (id) =>
    set((state) => {
      const next = new Set(state.selectedIds);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { selectedIds: next };
    }),
  selectAll: (ids) => set({ selectedIds: new Set(ids) }),
  clearSelection: () => set({ selectedIds: new Set<string>() }),

  // ── View ───────────────────────────────────────────────────────────────
  view: readInitialView(),
  setView: (view) => {
    persistView(view);
    set({ view });
  },

  // ── Modal targets ────────────────────────────────────────────────────────
  detailResource: null,
  setDetailResource: (resource) => set({ detailResource: resource }),

  showAddModal: false,
  setShowAddModal: (open) => set({ showAddModal: open }),

  editTarget: null,
  setEditTarget: (resource) => set({ editTarget: resource }),

  deleteTarget: null,
  setDeleteTarget: (resource) => set({ deleteTarget: resource }),

  // ── Detail prev/next navigation ──────────────────────────────────────────
  detailOrder: [],
  detailIndex: -1,
  openDetail: (resource, order) =>
    set({
      detailResource: resource,
      detailOrder: order,
      detailIndex: order.indexOf(resource.id),
    }),
  hasPrevDetail: () => get().detailIndex > 0,
  hasNextDetail: () => {
    const { detailIndex, detailOrder } = get();
    return detailIndex >= 0 && detailIndex < detailOrder.length - 1;
  },
  stepDetail: (delta) => {
    const { detailIndex, detailOrder } = get();
    const nextIndex = detailIndex + delta;
    if (nextIndex < 0 || nextIndex >= detailOrder.length) return null;
    const nextId = detailOrder[nextIndex] ?? null;
    set({ detailIndex: nextIndex });
    return nextId;
  },
}));
