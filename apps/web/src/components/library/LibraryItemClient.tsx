'use client';

import { Tag } from 'primereact/tag';

import { useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  getLibraryItem,
  publishLibraryItem,
  archiveLibraryItem,
  deleteLibraryItem,
  getDownloadUrl,
  type LibraryItem,
} from '@/lib/api/library';
import { ApiError } from '@/lib/api/client';
import { LibraryUploadDialog } from '@/components/library/LibraryUploadDialog';
import { LibraryEditForm } from '@/components/library/LibraryEditForm';
import { LibraryScanStatus } from '@/components/library/LibraryScanStatus';
import { LibraryProgressTracker } from '@/components/library/LibraryProgressTracker';
import { useConfirmDelete } from '@/hooks/useConfirmDelete';
import { DeleteConfirmDialog } from '@/components/DeleteConfirmDialog';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useLibraryOffline, opfsReadAsObjectUrl } from '@/hooks/useLibraryOffline';

// Lazy-loaded components
const LibraryAIPanel = dynamic(() => import('@/components/library/LibraryAIPanel').then(m => ({ default: m.LibraryAIPanel })), {
  loading: () => <div className="animate-pulse h-20 bg-[var(--lib-surface-2)] rounded-[var(--lib-radius-md)]"></div>
});
const LibraryAskChat = dynamic(() => import('@/components/library/LibraryAskChat').then(m => ({ default: m.LibraryAskChat })), {
  loading: () => <div className="animate-pulse h-64 bg-[var(--lib-surface-2)] rounded-[var(--lib-radius-md)]"></div>
});
const LibraryVersionHistory = dynamic(() => import('@/components/library/LibraryVersionHistory').then(m => ({ default: m.LibraryVersionHistory })), {
  loading: () => <div className="animate-pulse h-40 bg-[var(--lib-surface-2)] rounded-[var(--lib-radius-md)]"></div>
});
const LibraryRelatedItems = dynamic(() => import('@/components/library/LibraryRelatedItems').then(m => ({ default: m.LibraryRelatedItems })), {
  loading: () => <div className="animate-pulse h-32 bg-[var(--lib-surface-2)] rounded-[var(--lib-radius-md)]"></div>
});
const LibraryAccessLog = dynamic(() => import('@/components/library/LibraryAccessLog').then(m => ({ default: m.LibraryAccessLog })), {
  loading: () => <div className="animate-pulse h-40 bg-[var(--lib-surface-2)] rounded-[var(--lib-radius-md)]"></div>
});

const TYPE_ICONS: Record<string, string> = {
  document: '📄',
  link: '🔗',
  video: '🎬',
  image: '🖼️',
  audio: '🎵',
  embed: '📦',
};

const STATUS_STYLE: Record<string, React.CSSProperties> = {
  published: { background: '#dcfce7', color: '#15803d' },
  draft: { background: '#fef9c3', color: '#854d0e' },
  archived: { background: '#f1f5f9', color: '#64748b' },
};

import { LibraryCollapsible } from '@/components/library/LibraryCollapsible';
import { LibraryAssetPreview } from '@/components/library/LibraryAssetPreview';

export function LibraryItemClient({ initialData, featureAIPanel, featureOfflineAccess = false, roles }: { initialData: LibraryItem; featureAIPanel: boolean; featureOfflineAccess?: boolean; roles: string[] }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const tUpload = useTranslations('library.upload');
  const t = useTranslations('dashboardPages');
  
  const { data: item, error: queryError } = useQuery({
    queryKey: ['library', initialData.id],
    queryFn: () => getLibraryItem(initialData.id),
    initialData,
    staleTime: Infinity,
  });

  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showReplace, setShowReplace] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const { confirmation, showConfirm, handleConfirm, handleCancel } = useConfirmDelete();
  const offline = useLibraryOffline(item);

  function act(fn: () => Promise<void>, label: string, actionLabel: string, severity: 'success' | 'info' | 'warning' | 'danger' | 'secondary' = 'info') {
    showConfirm(
      label,
      `${label}?`,
      async () => {
        setBusy(true);
        try {
          await fn();
          router.refresh();
          router.push('/library');
        } catch (e) {
          setActionError(e instanceof ApiError ? e.code : (e as Error).message);
          setBusy(false);
        }
      },
      actionLabel,
      severity
    );
  }

  async function onDownload() {
    if (!item) return;
    setBusy(true);
    try {
      // Serve from OPFS when offline and pinned
      if (!offline.isOnline && offline.isPinned) {
        const db = await import('@/lib/db/offline-db').then((m) => m.getOfflineDb());
        const rec = await db.libraryOffline.get(item.id);
        if (rec) {
          const objUrl = await opfsReadAsObjectUrl(rec.opfsPath);
          const a = document.createElement('a');
          a.href = objUrl;
          a.download = item.fileName ?? item.name;
          a.click();
          URL.revokeObjectURL(objUrl);
          return;
        }
      }
      const { url } = await getDownloadUrl(item.id);
      window.open(url, '_blank');
    } catch (e) {
      setActionError(e instanceof ApiError ? e.code : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const error = actionError ?? (queryError ? (queryError as Error).message : null);

  useWebSocket({
    onMessage: useCallback((event: string, payload: unknown) => {
      if (event !== 'notification:new') return;
      const p = payload as { id?: string };
      if (p.id === item.id) {
        queryClient.invalidateQueries({ queryKey: ['library', item.id] });
      }
    }, [item.id, queryClient]),
  });

  if (error) {
    return <main className="max-w-4xl mx-auto p-6"><p className="text-red-600 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3 rounded-[var(--lib-radius-md)]">{error}</p></main>;
  }

  const statusStyle = STATUS_STYLE[item.status] ?? STATUS_STYLE.archived;
  const isFile = ['document', 'image', 'audio', 'video'].includes(item.type);

  return (
    <main className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 pb-24 font-[var(--lib-font)]">
      <p className="text-sm text-[var(--lib-fg-muted)] mb-4">
        <Link href="/library" className="hover:text-[var(--lib-accent)] transition-colors">{t('library.title')}</Link> / <span className="text-[var(--lib-fg)] font-medium">{item.name}</span>
      </p>
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-8 items-start">
      <div className="space-y-6">

        <div className="flex flex-col gap-6 items-start lg:min-w-0 w-full">
          <div className="w-full">
            <LibraryAssetPreview item={item} />
          </div>

          {/* Main Details Card */}
          <div className="bg-[var(--lib-surface)] border border-[var(--lib-border)] rounded-[var(--lib-radius-xl)] p-6 shadow-[var(--lib-shadow)] space-y-6 w-full">
            <div className="flex justify-between items-start gap-4 flex-wrap">
              <div className="flex items-center gap-4">
                <span className="text-3xl">{TYPE_ICONS[item.type] ?? '📁'}</span>
                <div>
                  <h1 className="text-2xl font-bold text-[var(--lib-fg)] m-0 flex items-center gap-3">
                    {item.name}
                    <LibraryScanStatus item={item} variant="badge" />
                  </h1>
                  {item.description && <p className="text-[var(--lib-fg-muted)] mt-1 text-sm">{item.description}</p>}
                  <LibraryScanStatus item={item} variant="banner" />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span style={{ ...STATUS_STYLE[item.status] ?? STATUS_STYLE.archived, padding: '4px 12px', borderRadius: 12, fontSize: 12, fontWeight: 600 }}>
                  {item.status}
                </span>
                <button
                  type="button"
                  onClick={() => setIsEditing(!isEditing)}
                  className="text-sm text-[var(--lib-fg-muted)] bg-[var(--lib-surface-2)] hover:bg-[var(--lib-accent-surf)] hover:text-[var(--lib-accent)] px-3 py-1.5 rounded-[var(--lib-radius-md)] transition-colors"
                >
                  {isEditing ? 'Cancel Edit' : 'Edit'}
                </button>
              </div>
            </div>

        {isEditing ? (
          <div className="border-t border-[var(--lib-border)] pt-6">
            <LibraryEditForm
              item={item}
              onUpdated={(updated) => {
                queryClient.setQueryData(['library', item.id], updated);
                setIsEditing(false);
              }}
            />
          </div>
        ) : (
          <div className="border-t border-[var(--lib-border)] pt-6">
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm text-[var(--lib-fg)]">
              <div><dt className="text-[var(--lib-fg-muted)] font-semibold uppercase text-xs">Type</dt><dd className="mt-1">{item.type}</dd></div>
              <div><dt className="text-[var(--lib-fg-muted)] font-semibold uppercase text-xs">Category</dt><dd className="mt-1">{item.categoryCt ?? '—'}</dd></div>
              <div>
                <dt className="text-[var(--lib-fg-muted)] font-semibold uppercase text-xs">Tags</dt>
                <dd className="mt-1 flex flex-wrap gap-1">
                  {item.tags.length > 0 ? (
                    item.tags.map(tag => <Tag key={tag} value={tag} rounded className="bg-[var(--lib-accent-surf)] text-[var(--lib-accent)] font-medium px-2 py-0.5 text-xs border border-[var(--lib-accent-border)]" />)
                  ) : '—'}
                </dd>
              </div>
              <div><dt className="text-[var(--lib-fg-muted)] font-semibold uppercase text-xs">Views</dt><dd className="mt-1">{item.viewCount}</dd></div>
              <div><dt className="text-[var(--lib-fg-muted)] font-semibold uppercase text-xs">Downloads</dt><dd className="mt-1">{item.downloadCount}</dd></div>
              <div><dt className="text-[var(--lib-fg-muted)] font-semibold uppercase text-xs">Created</dt><dd className="mt-1">{new Date(item.createdAt).toLocaleString()}</dd></div>
              {item.expiresAt && <div><dt className="text-[var(--lib-fg-muted)] font-semibold uppercase text-xs">Expires</dt><dd className="mt-1">{new Date(item.expiresAt).toLocaleString()}</dd></div>}
              {item.fileSize !== null && <div><dt className="text-[var(--lib-fg-muted)] font-semibold uppercase text-xs">Size</dt><dd className="mt-1">{(item.fileSize / 1024).toFixed(1)} KB</dd></div>}
            </dl>
          </div>
        )}

        {!isEditing && item.url && (
          <div className="pt-4 border-t border-[var(--lib-border)]">
            <p className="text-[var(--lib-fg-muted)] font-semibold uppercase text-xs mb-1">URL</p>
            <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-[var(--lib-accent)] hover:underline break-all">{item.url}</a>
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-4 border-t border-[var(--lib-border)]">
          {isFile && item.status === 'published' && item.scanStatus !== 'INFECTED' && (
            <button type="button" onClick={onDownload} disabled={busy} className="bg-[var(--lib-accent)] text-[var(--color-primary-fg)] px-4 py-2 rounded-[var(--lib-radius-md)] hover:opacity-90 text-sm font-medium transition-all">
              {t('library.actions.download')}
            </button>
          )}
          {featureOfflineAccess && isFile && item.status === 'published' && item.scanStatus !== 'INFECTED' && (
            offline.supported ? (
              <button
                type="button"
                onClick={() => offline.isPinned ? offline.unpin() : offline.pin()}
                disabled={busy || offline.isPinning || offline.isUnpinning}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-[var(--lib-radius-md)] text-sm font-medium transition-colors border ${
                  offline.isPinned
                    ? 'bg-[var(--lib-accent-surf)] border-[var(--lib-accent-border)] text-[var(--lib-accent)] hover:opacity-90'
                    : 'bg-[var(--lib-surface)] border-[var(--lib-border)] text-[var(--lib-fg)] hover:bg-[var(--lib-surface-2)]'
                }`}
              >
                <i className={`pi ${offline.isPinned ? 'pi-map-marker' : 'pi-download'} text-[13px]`} />
                {offline.isPinning
                  ? t('library.offline.pinning')
                  : offline.isUnpinning
                  ? t('library.offline.unpinning')
                  : offline.isPinned
                  ? t('library.offline.unpin')
                  : t('library.offline.pin')}
              </button>
            ) : (
              <span className="text-xs text-[var(--lib-fg-subtle)] self-center">
                {t('library.offline.notSupported')}
              </span>
            )
          )}
          {!offline.isOnline && isFile && !offline.isPinned && (
            <span className="text-xs text-amber-600 dark:text-amber-400 self-center">
              {t('library.offline.unavailable')}
            </span>
          )}
          {isFile && (
            <button type="button" onClick={() => setShowReplace(true)} disabled={busy} className="bg-[var(--lib-surface)] border border-[var(--lib-border)] text-[var(--lib-fg)] px-4 py-2 rounded-[var(--lib-radius-md)] hover:bg-[var(--lib-surface-2)] text-sm font-medium transition-colors">
              {tUpload('replace.title')}
            </button>
          )}
          {item.status === 'draft' && (
            <button type="button" onClick={() => act(() => publishLibraryItem(item.id), t('library.actions.publishConfirm'), t('library.actions.publish'), 'success')} disabled={busy} className="bg-green-600 text-white px-4 py-2 rounded-[var(--lib-radius-md)] hover:bg-green-700 text-sm font-medium transition-colors">
              {t('library.actions.publish')}
            </button>
          )}
          {item.status !== 'archived' && (
            <button type="button" onClick={() => act(() => archiveLibraryItem(item.id), t('library.actions.archiveConfirm'), t('library.actions.archive'), 'warning')} disabled={busy} className="bg-[var(--lib-surface)] border border-[var(--lib-border)] text-[var(--lib-fg)] px-4 py-2 rounded-[var(--lib-radius-md)] hover:bg-[var(--lib-surface-2)] text-sm font-medium transition-colors">
              {t('library.actions.archive')}
            </button>
          )}
          <button type="button" onClick={() => act(() => deleteLibraryItem(item.id), t('library.actions.deleteConfirm'), t('library.actions.delete'), 'danger')} disabled={busy} className="bg-[var(--lib-surface)] border border-red-300 text-red-600 px-4 py-2 rounded-[var(--lib-radius-md)] hover:bg-red-50 text-sm font-medium transition-colors dark:bg-transparent dark:border-red-900/50 dark:hover:bg-red-900/20">
            {t('library.actions.delete')}
          </button>
          </div>
        </div>
      </div>

      <LibraryProgressTracker item={item} />

      </div>

      <div className="space-y-6 lg:sticky lg:top-8">
        {featureAIPanel && (
          <>
            <LibraryCollapsible title="Ask Document" icon="pi-sparkles" defaultOpen={true}>
              <LibraryAskChat item={item} />
            </LibraryCollapsible>
            {item.status === 'published' && (
              <LibraryCollapsible title="AI Insights" icon="pi-bolt">
                <LibraryAIPanel item={item} />
              </LibraryCollapsible>
            )}
          </>
        )}

        <LibraryCollapsible title="Related Items" icon="pi-link">
          <LibraryRelatedItems item={item} />
        </LibraryCollapsible>

        <LibraryCollapsible title="Version History" icon="pi-history">
          <LibraryVersionHistory item={item} />
        </LibraryCollapsible>

        {roles.includes('library:write') && (
          <LibraryCollapsible title="Access Log" icon="pi-list">
            <LibraryAccessLog item={item} />
          </LibraryCollapsible>
        )}
      </div>
      </div>

      <LibraryUploadDialog
        visible={showReplace}
        onHide={() => setShowReplace(false)}
        replaceItemId={item.id}
        currentFileName={item.fileName ?? undefined}
        onUploaded={() => {
          queryClient.invalidateQueries({ queryKey: ['library', item.id] });
          queryClient.invalidateQueries({ queryKey: ['library', item.id, 'versions'] });
        }}
      />

      <DeleteConfirmDialog
        confirmation={confirmation}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
        loading={confirmation?.loading ?? false}
      />

      {offline.quotaWarning && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-[2px]">
          <div className="bg-[var(--lib-surface)] rounded-[var(--lib-radius-2xl)] border border-[var(--lib-border)] p-6 max-w-sm w-full shadow-[var(--lib-shadow)]">
            <h2 className="text-base font-semibold text-[var(--lib-fg)] mb-2">
              {t('library.offline.quotaWarningTitle')}
            </h2>
            <p className="text-sm text-[var(--lib-fg-muted)] mb-4">
              {t('library.offline.quotaWarning')}
            </p>
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={offline.dismissQuotaWarning}
                className="px-4 py-2 text-sm text-[var(--lib-fg-muted)] border border-[var(--lib-border)] rounded-[var(--lib-radius-md)] hover:bg-[var(--lib-surface-2)] transition-colors"
              >
                {t('library.offline.cancel')}
              </button>
              <button
                type="button"
                onClick={offline.confirmPin}
                className="px-4 py-2 text-sm font-medium text-[var(--color-primary-fg)] bg-[var(--lib-accent)] rounded-[var(--lib-radius-md)] hover:opacity-90 transition-all"
              >
                {t('library.offline.confirmAnyway')}
              </button>
            </div>
          </div>
        </div>
      )}

      {offline.error && (
        <p className="fixed bottom-4 right-4 text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 px-4 py-2 rounded-[var(--lib-radius-lg)] shadow-[var(--lib-shadow)] z-50">
          {offline.error}
        </p>
      )}
    </main>
  );
}
