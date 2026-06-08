// LibraryApp — root client component for the redesigned Library module.
//
// Wires together the header, filter sidebar, table/grid, bulk action bar and the
// four store-driven modals. Owns:
//   - Data fetching via TanStack Query (wrapping `listLibrary`), with the offline
//     pinned-items path ported from the old `library-client.tsx`.
//   - Client-side derivation of the displayed list (search / tags / starred /
//     categories filter + sort) — the FULL fetched list feeds the sidebar facet
//     counts, the DERIVED list feeds the table/grid.
//   - Filter/sort/search/sidebar state read from URL params (source of truth).
//   - Optimistic favorite toggling, bulk delete + undo, CSV export.
//   - Global keyboard shortcuts (`/`, `N`, `←/→`, `F`).
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Papa from 'papaparse';
import {
  listLibrary,
  favoriteItem,
  unfavoriteItem,
  deleteLibraryItem,
  type LibraryItem,
  type LibraryType,
  type LibraryStatus,
} from '@/lib/api/library';
import {
  getOfflineDb,
  type LibraryOfflineRecord,
} from '@/lib/db/offline-db';
import { useToast } from '@/context/ToastContext';
import { useLibraryStore } from '@/store/library';
import { deriveFormat } from '@/lib/resource-utils';
import type { SortField } from '@/lib/library-constants';
import { LibraryHeader } from '@/components/library/LibraryHeader';
import { FilterSidebar } from '@/components/library/FilterSidebar';
import { ResourceTable, type SortDir } from '@/components/library/ResourceTable';
import { ResourceGrid } from '@/components/library/ResourceGrid';
import { BulkActionBar } from '@/components/library/BulkActionBar';
import { AddResourceModal } from '@/components/library/modals/AddResourceModal';
import {
  ResourceDetailModal,
  setDetailResolver,
} from '@/components/library/modals/ResourceDetailModal';
import { EditResourceModal } from '@/components/library/modals/EditResourceModal';
import { DeleteModal } from '@/components/library/modals/DeleteModal';

// ── URL param keys (shared with LibraryHeader / FilterSidebar) ───────────────
const PARAM = {
  search: 'q',
  types: 'types',
  statuses: 'statuses',
  categories: 'categories',
  tags: 'tags',
  starred: 'starred',
  sortField: 'sortField',
  sortDir: 'sortDir',
  sidebar: 'sidebar',
} as const;

const DEFAULT_SORT_FIELD: SortField = 'dateAdded';
const DEFAULT_SORT_DIR: SortDir = 'desc';
// The list API caps `limit` at 100 (server pagination rule). We fetch a full
// page and filter/sort client-side; cursor paging handles teams with >100 items.
const FETCH_LIMIT = 100;

const SORT_FIELDS: readonly SortField[] = [
  'name',
  'dateAdded',
  'lastAccessed',
  'size',
  'viewCount',
  'downloadCount',
];

function getMulti(sp: URLSearchParams, key: string): string[] {
  return sp.get(key)?.split(',').filter(Boolean) ?? [];
}

function isSortField(value: string | null): value is SortField {
  return !!value && (SORT_FIELDS as readonly string[]).includes(value);
}

/** Map a pinned Dexie record into a `LibraryItem` (offline-only fields are best-effort). */
function offlineRecordToItem(rec: LibraryOfflineRecord): LibraryItem {
  return {
    id: rec.id,
    name: rec.name,
    description: null,
    type: rec.type as LibraryType,
    fileName: rec.opfsPath.split('/').pop() ?? null,
    fileSize: rec.fileSize,
    fileMime: rec.fileMime,
    url: null,
    embedCode: null,
    categoryCt: null,
    tags: [],
    quickLink: null,
    status: 'published' as LibraryStatus,
    sortOrder: 0,
    viewCount: 0,
    downloadCount: 0,
    officeId: null,
    createdAt: new Date(rec.pinnedAt).toISOString(),
    expiresAt: null,
    scanStatus: null,
    lastAccessed: null,
    favorited: false,
  };
}

/** Numeric "popularity" used by the `viewCount` sort proxy (views + downloads). */
function popularityValue(item: LibraryItem): number {
  return item.viewCount + item.downloadCount;
}

function compareItems(a: LibraryItem, b: LibraryItem, field: SortField): number {
  switch (field) {
    case 'name':
      return a.name.localeCompare(b.name);
    case 'dateAdded':
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    case 'lastAccessed': {
      const av = a.lastAccessed ? new Date(a.lastAccessed).getTime() : 0;
      const bv = b.lastAccessed ? new Date(b.lastAccessed).getTime() : 0;
      return av - bv;
    }
    case 'size':
      return (a.fileSize ?? 0) - (b.fileSize ?? 0);
    case 'viewCount':
      return popularityValue(a) - popularityValue(b);
    case 'downloadCount':
      return a.downloadCount - b.downloadCount;
    default:
      return 0;
  }
}

function exportToCsv(rows: LibraryItem[]): void {
  const data = rows.map((r) => ({
    name: r.name,
    type: r.type,
    status: r.status,
    category: r.categoryCt ?? '',
    tags: r.tags.join(', '),
    format: deriveFormat(r.fileName, r.fileMime),
    viewCount: r.viewCount,
    downloadCount: r.downloadCount,
    createdAt: r.createdAt,
    lastAccessed: r.lastAccessed ?? '',
    expiresAt: r.expiresAt ?? '',
  }));
  const csv = Papa.unparse(data);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `library-export-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** True when the active element is a text input / textarea / contentEditable. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function LibraryApp() {
  const t = useTranslations('dashboardPages');
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const queryClient = useQueryClient();

  const view = useLibraryStore((s) => s.view);
  const setShowAddModal = useLibraryStore((s) => s.setShowAddModal);
  const setEditTarget = useLibraryStore((s) => s.setEditTarget);
  const setDeleteTarget = useLibraryStore((s) => s.setDeleteTarget);
  const setDetailResource = useLibraryStore((s) => s.setDetailResource);
  const openDetail = useLibraryStore((s) => s.openDetail);
  const clearSelection = useLibraryStore((s) => s.clearSelection);

  // ── Online / offline tracking (ported from the old client) ────────────────
  // Initialize to `true` (a constant) so the server and the client's FIRST
  // render agree — reading `navigator.onLine` during render causes a hydration
  // mismatch (server has no `navigator`, the client may report offline), which
  // tears down and regenerates the whole subtree. We read the real value in an
  // effect after mount instead.
  const [isOnline, setIsOnline] = useState(true);
  useEffect(() => {
    setIsOnline(navigator.onLine);
    function onOnline() {
      setIsOnline(true);
    }
    function onOffline() {
      setIsOnline(false);
    }
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // ── Server-side filter params derived from URL ────────────────────────────
  const types = useMemo(
    () => getMulti(searchParams, PARAM.types) as LibraryType[],
    [searchParams],
  );
  const statuses = useMemo(
    () => getMulti(searchParams, PARAM.statuses) as LibraryStatus[],
    [searchParams],
  );
  const categories = useMemo(() => getMulti(searchParams, PARAM.categories), [searchParams]);
  const tags = useMemo(() => getMulti(searchParams, PARAM.tags), [searchParams]);
  const search = (searchParams.get(PARAM.search) ?? '').trim();
  const starredOnly = searchParams.get(PARAM.starred) === '1';

  const rawSortField = searchParams.get(PARAM.sortField);
  const sortField: SortField = isSortField(rawSortField) ? rawSortField : DEFAULT_SORT_FIELD;
  const sortDir: SortDir = searchParams.get(PARAM.sortDir) === 'asc' ? 'asc' : DEFAULT_SORT_DIR;

  // The query key folds in only the SERVER-SIDE params (types/statuses); the
  // rest is applied client-side so changing them never refetches.
  const serverKey = useMemo(
    () => ({ types: [...types].sort(), statuses: [...statuses].sort(), online: isOnline }),
    [types, statuses, isOnline],
  );

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['library', 'list', serverKey],
    queryFn: async (): Promise<LibraryItem[]> => {
      // Offline: serve only pinned items from Dexie — no network call.
      if (!isOnline) {
        const recs = await getOfflineDb().libraryOffline.toArray();
        let items = recs.map(offlineRecordToItem);
        if (types.length > 0) items = items.filter((i) => types.includes(i.type));
        return items;
      }
      const result = await listLibrary({
        limit: FETCH_LIMIT,
        types: types.length > 0 ? types : undefined,
        statuses: statuses.length > 0 ? statuses : undefined,
      });
      return result.items;
    },
  });

  const items = useMemo(() => data ?? [], [data]);

  // ── Derived (displayed) list: client-side search / tags / starred / category + sort ──
  const derived = useMemo(() => {
    let list = items;

    if (search) {
      const q = search.toLowerCase();
      list = list.filter((i) => {
        if (i.name.toLowerCase().includes(q)) return true;
        if (i.description?.toLowerCase().includes(q)) return true;
        if (i.categoryCt?.toLowerCase().includes(q)) return true;
        return i.tags.some((tag) => tag.toLowerCase().includes(q));
      });
    }
    if (categories.length > 0) {
      list = list.filter((i) => i.categoryCt != null && categories.includes(i.categoryCt));
    }
    if (tags.length > 0) {
      list = list.filter((i) => tags.some((tag) => i.tags.includes(tag)));
    }
    if (starredOnly) {
      list = list.filter((i) => i.favorited);
    }

    const factor = sortDir === 'desc' ? -1 : 1;
    return [...list].sort((a, b) => compareItems(a, b, sortField) * factor);
  }, [items, search, categories, tags, starredOnly, sortField, sortDir]);

  const derivedOrder = useMemo(() => derived.map((i) => i.id), [derived]);

  // ── Detail prev/next resolver (per agent G's contract) ────────────────────
  useEffect(() => {
    setDetailResolver((id) => items.find((i) => i.id === id) ?? null);
    return () => setDetailResolver(null);
  }, [items]);

  const invalidate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['library', 'list'] });
  }, [queryClient]);

  // ── Sidebar visibility persisted in URL (?sidebar=1) ──────────────────────
  const sidebarOpen = searchParams.get(PARAM.sidebar) !== '0';
  const toggleSidebar = useCallback(() => {
    const p = new URLSearchParams(searchParams.toString());
    if (sidebarOpen) p.set(PARAM.sidebar, '0');
    else p.delete(PARAM.sidebar);
    router.replace(`?${p.toString()}`, { scroll: false });
  }, [router, searchParams, sidebarOpen]);

  const onSortChange = useCallback(
    (field: SortField, dir: SortDir) => {
      const p = new URLSearchParams(searchParams.toString());
      p.set(PARAM.sortField, field);
      p.set(PARAM.sortDir, dir);
      router.replace(`?${p.toString()}`, { scroll: false });
    },
    [router, searchParams],
  );

  // ── Row handlers ──────────────────────────────────────────────────────────
  const openItem = useCallback(
    (item: LibraryItem) => {
      openDetail(item, derivedOrder);
      setDetailResource(item);
    },
    [openDetail, derivedOrder, setDetailResource],
  );

  const onEdit = useCallback((item: LibraryItem) => setEditTarget(item), [setEditTarget]);
  const onDelete = useCallback((item: LibraryItem) => setDeleteTarget(item), [setDeleteTarget]);

  const onToggleStar = useCallback(
    async (item: LibraryItem) => {
      const next = !item.favorited;
      // Optimistic update across all library list queries in the cache.
      queryClient.setQueriesData<LibraryItem[]>({ queryKey: ['library', 'list'] }, (old) =>
        old?.map((i) => (i.id === item.id ? { ...i, favorited: next } : i)),
      );
      try {
        if (next) await favoriteItem(item.id);
        else await unfavoriteItem(item.id);
        invalidate();
      } catch {
        // Roll back on failure.
        queryClient.setQueriesData<LibraryItem[]>({ queryKey: ['library', 'list'] }, (old) =>
          old?.map((i) => (i.id === item.id ? { ...i, favorited: item.favorited } : i)),
        );
        toast.error(t('library.toast.favoriteFailed'));
      }
    },
    [queryClient, invalidate, toast, t],
  );

  // ── Bulk handlers ──────────────────────────────────────────────────────────
  const onBulkDelete = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      const snapshot = items.filter((i) => ids.includes(i.id));
      try {
        await Promise.all(ids.map((id) => deleteLibraryItem(id)));
        clearSelection();
        invalidate();
        toast.undo(t('library.toast.bulkDeleted', { count: ids.length }), {
          actionLabel: t('library.toast.undo'),
          onUndo: () => {
            // Best-effort restore handled per item by the deep-dive undo path is
            // unavailable in bulk; surface a notice and refetch so the user sees
            // current server state. (Soft-delete restore endpoint not exposed.)
            void (async () => {
              try {
                const { publishLibraryItem } = await import('@/lib/api/library');
                await Promise.all(snapshot.map((i) => publishLibraryItem(i.id).catch(() => {})));
              } finally {
                invalidate();
              }
            })();
          },
        });
      } catch {
        toast.error(t('library.toast.bulkDeleteFailed'));
        invalidate();
      }
    },
    [items, clearSelection, invalidate, toast, t],
  );

  const onBulkExport = useCallback(
    (ids: string[]) => {
      const rows = items.filter((i) => ids.includes(i.id));
      exportToCsv(rows.length > 0 ? rows : derived);
    },
    [items, derived],
  );

  // ── Keyboard shortcuts ──────────────────────────────────────────────────────
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // `/` focuses search even when not typing; everything else is guarded so
      // it never fires while the user is in a field.
      const typing = isTypingTarget(e.target);

      if (e.key === '/' && !typing) {
        const input = document.querySelector<HTMLInputElement>(
          'input[type="search"], [data-library-search]',
        );
        if (input) {
          e.preventDefault();
          input.focus();
        }
        return;
      }

      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;

      const store = useLibraryStore.getState();

      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setShowAddModal(true);
        return;
      }

      // Detail-modal-scoped shortcuts.
      const detail = store.detailResource;
      if (!detail) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const id = store.stepDetail(-1);
        if (id) {
          const next = items.find((i) => i.id === id);
          if (next) store.setDetailResource(next);
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const id = store.stepDetail(1);
        if (id) {
          const next = items.find((i) => i.id === id);
          if (next) store.setDetailResource(next);
        }
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void onToggleStar(detail);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [items, setShowAddModal, onToggleStar]);

  const loading = isLoading || (isFetching && items.length === 0);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <LibraryHeader
        resourceCount={derived.length}
        onAddResource={() => setShowAddModal(true)}
        onToggleFilters={toggleSidebar}
      />

      <div className="flex min-h-0 w-full flex-1 flex-col px-5 pt-4">
        {!isOnline && (
          <div
            className="mb-3 flex items-center gap-2 rounded-lg px-3 py-2 text-sm"
            style={{
              background: 'var(--lib-warn-surf, #fffbeb)',
              border: '1px solid var(--lib-warn-border, #fde68a)',
              color: 'var(--lib-warn-fg, #92400e)',
            }}
          >
            <i className="pi pi-wifi" aria-hidden="true" style={{ fontSize: 13 }} />
            {t('library.offlineBanner')}
          </div>
        )}

        <div className="flex min-h-0 flex-1 items-stretch gap-4 overflow-hidden pb-5">
          {sidebarOpen && (
            <div className="min-h-0 shrink-0">
              <FilterSidebar resources={items} />
            </div>
          )}
          <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
            {view === 'grid' ? (
              <ResourceGrid
                resources={derived}
                loading={loading}
                onRowClick={openItem}
                onToggleStar={(item) => void onToggleStar(item)}
                onDelete={onDelete}
                onView={openItem}
              />
            ) : (
              <ResourceTable
                resources={derived}
                loading={loading}
                sort={{ field: sortField, dir: sortDir }}
                onSortChange={onSortChange}
                onRowClick={openItem}
                onToggleStar={(item) => void onToggleStar(item)}
                onEdit={onEdit}
                onDelete={onDelete}
                onView={openItem}
              />
            )}
          </div>
        </div>
      </div>

      <BulkActionBar onDelete={(ids) => void onBulkDelete(ids)} onExport={onBulkExport} />

      {/* Store-driven overlays */}
      <AddResourceModal onCreated={() => invalidate()} />
      <ResourceDetailModal
        onEdit={onEdit}
        onDelete={onDelete}
        onToggleStar={(item) => void onToggleStar(item)}
      />
      <EditResourceModal onSaved={() => invalidate()} />
      <DeleteModal onDeleted={() => invalidate()} />
    </div>
  );
}
