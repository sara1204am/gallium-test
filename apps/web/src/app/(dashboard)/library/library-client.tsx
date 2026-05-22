'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { DataBrowser } from '@/components/DataBrowser/DataBrowser';
import type { ColumnDef, DataPage, DataParams } from '@/components/DataBrowser/types';
import { formatDate } from '@/lib/format/datetime';
import {
  listLibrary,
  publishLibraryItem,
  archiveLibraryItem,
  deleteLibraryItem,
  createLinkItem,
  bulkPublishItems,
  bulkArchiveItems,
  bulkTagItems,
  type LibraryItem,
  type LibraryType,
  type LibraryStatus,
  type BulkResult,
} from '@/lib/api/library';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/client';
import { LibraryUploadDialog } from '@/components/library/LibraryUploadDialog';
import { LibraryFilterBar } from '@/components/library/LibraryFilterBar';
import { LibraryBulkToolbar } from '@/components/library/LibraryBulkToolbar';
import { useConfirmDelete } from '@/hooks/useConfirmDelete';
import { DeleteConfirmDialog } from '@/components/DeleteConfirmDialog';
import Papa from 'papaparse';
import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { getOfflineDb, type LibraryOfflineRecord } from '@/lib/db/offline-db';

// ─── Active filter chips (shown above the table as subToolbar) ────────────────

function ActiveFilterChips({
  searchParams,
  router,
}: {
  searchParams: ReturnType<typeof import('next/navigation').useSearchParams>;
  router: AppRouterInstance;
}) {
  const types = searchParams.get('types')?.split(',').filter(Boolean) ?? [];
  const statuses = searchParams.get('statuses')?.split(',').filter(Boolean) ?? [];
  const scanStatuses = searchParams.get('scanStatus')?.split(',').filter(Boolean) ?? [];
  const tags = searchParams.get('tags')?.split(',').filter(Boolean) ?? [];
  const categoryCt = searchParams.get('categoryCt');

  const hasAny = types.length > 0 || statuses.length > 0 || scanStatuses.length > 0 || tags.length > 0 || !!categoryCt;
  if (!hasAny) return null;

  function removeMulti(key: string, value: string) {
    const p = new URLSearchParams(searchParams.toString());
    const current = p.get(key)?.split(',').filter(Boolean) ?? [];
    const next = current.filter((v) => v !== value);
    if (next.length === 0) p.delete(key); else p.set(key, next.join(','));
    router.replace(`?${p.toString()}`, { scroll: false });
  }

  function removeSingle(key: string) {
    const p = new URLSearchParams(searchParams.toString());
    p.delete(key);
    router.replace(`?${p.toString()}`, { scroll: false });
  }

  function clearAll() {
    router.replace('?', { scroll: false });
  }

  const chips: { label: string; remove: () => void }[] = [
    ...types.map((v) => ({ label: v, remove: () => removeMulti('types', v) })),
    ...statuses.map((v) => ({ label: v, remove: () => removeMulti('statuses', v) })),
    ...scanStatuses.map((v) => ({ label: v, remove: () => removeMulti('scanStatus', v) })),
    ...tags.map((v) => ({ label: `#${v}`, remove: () => removeMulti('tags', v) })),
    ...(categoryCt ? [{ label: categoryCt, remove: () => removeSingle('categoryCt') }] : []),
  ];

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '6px 0 8px' }}>
      {chips.map(({ label, remove }) => (
        <span key={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 8px 3px 10px', background: '#eff6ff', color: '#3730a3', border: '1px solid #c7d2fe', borderRadius: 20, fontSize: 13, fontWeight: 500 }}>
          {label}
          <button
            type="button"
            onClick={remove}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#818cf8', padding: 0, fontSize: 16, lineHeight: 1, display: 'flex' }}
            aria-label={`Remove ${label} filter`}
          >
            ×
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={clearAll}
        style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, color: '#6b7280', textDecoration: 'underline', padding: '2px 4px' }}
      >
        Clear all
      </button>
    </div>
  );
}

const TYPE_LABELS: Record<string, string> = {
  document: 'Document',
  link: 'Link',
  video: 'Video',
  image: 'Image',
  audio: 'Audio',
  embed: 'Embed',
};

const STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  published: { bg: '#dcfce7', color: '#15803d' },
  draft: { bg: '#fef9c3', color: '#854d0e' },
  archived: { bg: '#f1f5f9', color: '#64748b' },
};

const FILE_TYPES = ['document', 'image', 'audio', 'video'] as const;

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
  };
}

const STATIC_COLUMNS: ColumnDef<LibraryItem>[] = [
  {
    key: 'name',
    header: 'Name',
    sortable: true,
    filterable: false,
  },
  {
    key: 'type',
    header: 'Type',
    sortable: true,
    filterable: false,
    render: (v) => TYPE_LABELS[v as string] ?? (v as string),
  },
  {
    key: 'status',
    header: 'Status',
    sortable: true,
    filterable: false,
    render: (v) => {
      const s = STATUS_COLORS[v as string] ?? { bg: '#f1f5f9', color: '#64748b' };
      return (
        <span style={{ ...s, padding: '2px 8px', borderRadius: 12, fontSize: 12, fontWeight: 500 }}>
          {v as string}
        </span>
      );
    },
  },
  {
    key: 'categoryCt',
    header: 'Category',
    filterable: false,
    render: (v) => (v as string) ?? '—',
  },
  {
    key: 'viewCount',
    header: 'Views',
    sortable: true,
    width: 80,
  },
  {
    key: 'downloadCount',
    header: 'Downloads',
    sortable: true,
    width: 100,
  },
  {
    key: 'createdAt',
    header: 'Created',
    sortable: true,
    render: (v) => formatDate(v as string),
    width: 110,
  },
];

function exportToCsv(rows: LibraryItem[]) {
  const data = rows.map((r) => ({
    name: r.name,
    type: r.type,
    status: r.status,
    category: r.categoryCt ?? '',
    tags: r.tags.join(', '),
    viewCount: r.viewCount,
    downloadCount: r.downloadCount,
    createdAt: r.createdAt,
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

export function LibraryClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tUpload = useTranslations('library.upload');
  const t = useTranslations('dashboardPages');
  const [showCreate, setShowCreate] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedRows, setSelectedRows] = useState<LibraryItem[]>([]);
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(new Set());
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const { confirmation, showConfirm, handleConfirm, handleCancel } = useConfirmDelete();

  // Keep a ref so the stable fetchLibrary callback can read the current online state.
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;

  function refresh() { setRefreshKey((k) => k + 1); }

  // Load pinned IDs from Dexie + track online/offline changes.
  useEffect(() => {
    function loadPinned() {
      getOfflineDb()
        .libraryOffline.toArray()
        .then((recs) => setPinnedIds(new Set(recs.map((r) => r.id))));
    }
    loadPinned();

    function onOnline() { setIsOnline(true); setRefreshKey((k) => k + 1); }
    function onOffline() { setIsOnline(false); setRefreshKey((k) => k + 1); }
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Key changes when URL filter params change — causes DataBrowser to remount and re-fetch.
  const filterKey = useMemo(() => [
    searchParams.get('types') ?? '',
    searchParams.get('statuses') ?? '',
    searchParams.get('categoryCt') ?? '',
    searchParams.get('tags') ?? '',
    searchParams.get('scanStatus') ?? '',
    searchParams.get('officeId') ?? '',
  ].join('|'), [searchParams]);

  // Capture URL filter values in a ref so fetchLibrary closure stays stable.
  const filterRef = useRef({
    types: [] as LibraryType[],
    statuses: [] as LibraryStatus[],
    categoryCt: '',
    tags: [] as string[],
    scanStatus: '',
    officeId: '',
  });
  filterRef.current = {
    types: (searchParams.get('types')?.split(',').filter(Boolean) ?? []) as LibraryType[],
    statuses: (searchParams.get('statuses')?.split(',').filter(Boolean) ?? []) as LibraryStatus[],
    categoryCt: searchParams.get('categoryCt') ?? '',
    tags: searchParams.get('tags')?.split(',').filter(Boolean) ?? [],
    scanStatus: searchParams.get('scanStatus') ?? '',
    officeId: searchParams.get('officeId') ?? '',
  };

  const fetchLibrary = useCallback(async (params: DataParams): Promise<DataPage<LibraryItem>> => {
    // Offline: serve only pinned items from Dexie — no network call.
    if (!isOnlineRef.current) {
      const recs = await getOfflineDb().libraryOffline.toArray();
      const f = filterRef.current;
      let items = recs.map(offlineRecordToItem);
      if (f.types.length > 0) {
        items = items.filter((i) => f.types.includes(i.type as LibraryType));
      }
      if (params.search) {
        const q = params.search.toLowerCase();
        items = items.filter((i) => i.name.toLowerCase().includes(q));
      }
      return { rows: items, total: items.length };
    }

    const f = filterRef.current;
    const result = await listLibrary({
      cursor: params.cursor,
      limit: params.limit,
      search: params.search,
      types: f.types.length > 0 ? f.types : undefined,
      statuses: f.statuses.length > 0 ? f.statuses : undefined,
      categoryCt: f.categoryCt || undefined,
      scanStatus: f.scanStatus || undefined,
      officeId: f.officeId || undefined,
    });

    // Client-side tag filter (tags are JSON — server can't filter them efficiently).
    let items = result.items;
    if (f.tags.length > 0) {
      items = items.filter((item) => f.tags.some((tag) => item.tags.includes(tag)));
    }

    return { rows: items, nextCursor: result.nextCursor ?? undefined, total: result.total };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSelectionChange(ids: string[], rows: LibraryItem[]) {
    setSelectedIds(ids);
    setSelectedRows(rows);
  }

  async function handleBulkPublish(eligibleIds: string[]): Promise<BulkResult> {
    if (eligibleIds.length === 0) return { updated: 0, skipped: 0, failed: [] };
    setBulkBusy(true);
    try {
      const result = await bulkPublishItems(eligibleIds);
      refresh();
      return result;
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleBulkArchive(eligibleIds: string[]): Promise<BulkResult> {
    if (eligibleIds.length === 0) return { updated: 0, skipped: 0, failed: [] };
    setBulkBusy(true);
    try {
      const result = await bulkArchiveItems(eligibleIds);
      refresh();
      return result;
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleBulkTag(ids: string[], tags: string[]): Promise<BulkResult> {
    setBulkBusy(true);
    try {
      const result = await bulkTagItems(ids, tags);
      refresh();
      return result;
    } finally {
      setBulkBusy(false);
    }
  }

  // Pin indicator column — updates reactively when pinnedIds changes.
  const columns = useMemo<ColumnDef<LibraryItem>[]>(() => [
    {
      key: 'id',
      header: '',
      width: 32,
      render: (_v, row) => {
        if (!FILE_TYPES.includes(row.type as typeof FILE_TYPES[number])) return null;
        if (!pinnedIds.has(row.id)) return null;
        return (
          <i
            className="pi pi-map-marker text-indigo-500 text-[12px]"
            title="Pinned offline"
          />
        );
      },
    },
    ...STATIC_COLUMNS,
  ], [pinnedIds]);

  const activeChips = <ActiveFilterChips searchParams={searchParams} router={router} />;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginBottom: 12 }}>
        <button type="button" style={S.newBtn} onClick={() => setShowUpload(true)}>
          {tUpload('dialogTitle')}
        </button>
        <button type="button" style={S.secondaryBtn} onClick={() => setShowCreate(true)}>
          {t('library.addLinkBtn')}
        </button>
      </div>

      {showCreate && (
        <CreateLinkPanel
          onCreated={() => { setShowCreate(false); refresh(); }}
          onCancel={() => setShowCreate(false)}
        />
      )}

      {/* ── Two-column layout: filter sidebar + data table ── */}
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>

        {/* Left: filter sidebar (fixed width, offset aligns card top with search bar) */}
        <div style={{ width: 260, flexShrink: 0, paddingTop: 10 }}>
          <LibraryFilterBar />
        </div>

        {/* Right: bulk toolbar + table */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {!isOnline && (
            <div className="mb-3 flex items-center gap-2 px-3 py-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg text-sm text-amber-800 dark:text-amber-200">
              <i className="pi pi-wifi-off text-[13px]" />
              {t('library.offlineBanner')}
            </div>
          )}

          <LibraryBulkToolbar
            selectedIds={selectedIds}
            selectedRows={selectedRows}
            busy={bulkBusy}
            onPublish={handleBulkPublish}
            onArchive={handleBulkArchive}
            onTag={handleBulkTag}
            onExportCsv={exportToCsv}
            onClear={() => { setSelectedIds([]); setSelectedRows([]); refresh(); }}
          />

          <DataBrowser
            key={`${filterKey}-${refreshKey}-${isOnline ? 'on' : 'off'}`}
            moduleId={`library|${filterKey}|${isOnline ? 'on' : 'off'}`}
            columns={columns}
            fetchData={fetchLibrary}
            onRowClick={(row) => router.push(`/library/${row.id}`)}
            showCheckboxes
            onSelectionChange={handleSelectionChange}
            subToolbar={activeChips}
            rowActions={[
              {
                label: t('library.actions.publish'),
                disabled: (r) => r.status === 'published',
                onClick: async (r) => { await publishLibraryItem(r.id); refresh(); },
              },
              {
                label: t('library.actions.archive'),
                disabled: (r) => r.status === 'archived',
                onClick: async (r) => { await archiveLibraryItem(r.id); refresh(); },
                danger: true,
              },
              {
                label: t('library.actions.delete'),
                onClick: (r) => {
                  showConfirm(
                    t('library.actions.delete'),
                    t('library.deleteConfirm', { name: r.name }),
                    async () => { await deleteLibraryItem(r.id); refresh(); },
                  );
                },
                danger: true,
              },
            ]}
          />
        </div>
      </div>

      <LibraryUploadDialog
        visible={showUpload}
        onHide={() => setShowUpload(false)}
        onUploaded={refresh}
      />

      <DeleteConfirmDialog
        confirmation={confirmation}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
        loading={confirmation?.loading ?? false}
      />
    </div>
  );
}

// ─── Create link/embed panel ──────────────────────────────────────────────────

function CreateLinkPanel({ onCreated, onCancel }: { onCreated: () => void; onCancel: () => void }) {
  const t = useTranslations('dashboardPages');
  const [form, setForm] = useState({
    name: '',
    type: 'link' as 'link' | 'embed',
    url: '',
    embedCode: '',
    description: '',
    categoryCt: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof typeof form>(k: K, v: string) {
    setForm((prev) => ({ ...prev, [k]: v }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createLinkItem({
        name: form.name,
        type: form.type,
        url: form.url || undefined,
        embedCode: form.embedCode || undefined,
        description: form.description || undefined,
        categoryCt: form.categoryCt || undefined,
      });
      onCreated();
    } catch (e) {
      setError(e instanceof ApiError ? e.code : (e as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} style={S.panel}>
      <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 600 }}>{t('library.createPanel.title')}</h3>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <label style={S.field}>
          {t('library.createPanel.nameLabel')}
          <input required value={form.name} onChange={(e) => set('name', e.target.value)} style={S.input} />
        </label>
        <label style={S.field}>
          {t('library.createPanel.typeLabel')}
          <select value={form.type} onChange={(e) => set('type', e.target.value as 'link' | 'embed')} style={S.input}>
            <option value="link">{t('library.createPanel.typeLink')}</option>
            <option value="embed">{t('library.createPanel.typeEmbed')}</option>
          </select>
        </label>
      </div>
      {form.type === 'link' && (
        <label style={{ ...S.field, flex: 1 }}>
          {t('library.createPanel.urlLabel')}
          <input type="url" required value={form.url} onChange={(e) => set('url', e.target.value)} style={S.input} />
        </label>
      )}
      {form.type === 'embed' && (
        <label style={{ ...S.field, flex: 1 }}>
          {t('library.createPanel.embedLabel')}
          <textarea value={form.embedCode} onChange={(e) => set('embedCode', e.target.value)} style={{ ...S.input, resize: 'vertical', height: 80 }} />
        </label>
      )}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <label style={S.field}>
          {t('library.createPanel.categoryLabel')}
          <input value={form.categoryCt} onChange={(e) => set('categoryCt', e.target.value)} style={S.input} />
        </label>
        <label style={{ ...S.field, flex: 2 }}>
          {t('library.createPanel.descriptionLabel')}
          <input value={form.description} onChange={(e) => set('description', e.target.value)} style={S.input} />
        </label>
      </div>
      {error && <p style={S.error}>{error}</p>}
      <div style={{ display: 'flex', gap: 10, marginTop: 8, justifyContent: 'flex-end' }}>
        <button type="button" onClick={onCancel} style={S.cancelBtn} disabled={busy}>{t('library.createPanel.cancel')}</button>
        <button type="submit" style={S.saveBtn} disabled={busy}>{busy ? t('library.createPanel.saving') : t('library.createPanel.save')}</button>
      </div>
    </form>
  );
}

const S: Record<string, React.CSSProperties> = {
  newBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 18px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  secondaryBtn: { background: 'transparent', color: 'var(--color-fg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 18px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  panel: { background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: 20, marginBottom: 20, display: 'flex', flexDirection: 'column', gap: 12 },
  field: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: 'var(--color-muted)', flex: 1, minWidth: 180 },
  input: { padding: '7px 10px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', fontSize: 14, color: 'var(--color-fg)' },
  saveBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 20px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  cancelBtn: { background: 'transparent', color: 'var(--color-muted)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 16px', fontSize: 14, cursor: 'pointer' },
  error: { color: 'var(--color-danger)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px', margin: 0 },
};
