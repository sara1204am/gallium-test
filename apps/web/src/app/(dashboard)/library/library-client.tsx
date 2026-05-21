'use client';

import { useRouter } from 'next/navigation';
import { DataBrowser } from '@/components/DataBrowser/DataBrowser';
import type { ColumnDef, DataPage, DataParams } from '@/components/DataBrowser/types';
import { formatDate } from '@/lib/format/datetime';
import {
  listLibrary,
  publishLibraryItem,
  archiveLibraryItem,
  deleteLibraryItem,
  createLinkItem,
  type LibraryItem,
  type LibraryType,
  type LibraryStatus,
} from '@/lib/api/library';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/client';
import { LibraryUploadDialog } from '@/components/library/LibraryUploadDialog';
import { useConfirmDelete } from '@/hooks/useConfirmDelete';
import { DeleteConfirmDialog } from '@/components/DeleteConfirmDialog';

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

const COLUMNS: ColumnDef<LibraryItem>[] = [
  {
    key: 'name',
    header: 'Name',
    sortable: true,
    filterable: true,
    filterType: 'text',
  },
  {
    key: 'type',
    header: 'Type',
    filterable: true,
    filterType: 'select',
    filterOptions: Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label })),
    render: (v) => TYPE_LABELS[v as string] ?? (v as string),
  },
  {
    key: 'status',
    header: 'Status',
    filterable: true,
    filterType: 'select',
    filterOptions: [
      { value: 'draft', label: 'Draft' },
      { value: 'published', label: 'Published' },
      { value: 'archived', label: 'Archived' },
    ],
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
    filterable: true,
    filterType: 'text',
    render: (v) => v as string ?? '—',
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

async function fetchLibrary(params: DataParams): Promise<DataPage<LibraryItem>> {
  const result = await listLibrary({
    cursor: params.cursor,
    limit: params.limit,
    search: params.search,
    type: params.filters.type as LibraryType | undefined,
    status: params.filters.status as LibraryStatus | undefined,
    categoryCt: params.filters.categoryCt as string | undefined,
  });
  return { rows: result.items, nextCursor: result.nextCursor ?? undefined, total: result.total };
}

export function LibraryClient() {
  const router = useRouter();
  const tUpload = useTranslations('library.upload');
  const t = useTranslations('dashboardPages');
  const [showCreate, setShowCreate] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const { confirmation, showConfirm, handleConfirm, handleCancel } = useConfirmDelete();

  function refresh() { setRefreshKey((k) => k + 1); }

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

      <LibraryUploadDialog
        visible={showUpload}
        onHide={() => setShowUpload(false)}
        onUploaded={refresh}
      />

      {showCreate && (
        <CreateLinkPanel
          onCreated={() => { setShowCreate(false); refresh(); }}
          onCancel={() => setShowCreate(false)}
        />
      )}

      <DataBrowser
        key={refreshKey}
        moduleId="library"
        columns={COLUMNS}
        fetchData={fetchLibrary}
        onRowClick={(row) => router.push(`/library/${row.id}`)}
        exportFilename="library"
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
