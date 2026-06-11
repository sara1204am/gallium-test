'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { CompletionDashboard } from './dashboard/CompletionDashboard';
import { RecentlyEdited } from './recently-edited/RecentlyEdited';
import { TranslationsToolbar } from './toolbar/TranslationsToolbar';
import { KeyTable } from './table/KeyTable';
import { UndoDeleteToast } from './table/UndoDeleteToast';
import { EditPanel } from './edit-panel/EditPanel';
import { ImportWizard } from './modals/ImportWizard';
import { DeleteConfirmDialog } from './modals/DeleteConfirmDialog';
import { QuickSearchDialog } from './modals/QuickSearchDialog';
import { PublishDialog } from './modals/PublishDialog';
import { KeyHistoryModal } from './modals/KeyHistoryModal';
import { AIChecksModal } from './modals/AIChecksModal';
import { AIBulkReviewDialog } from './modals/AIBulkReviewDialog';
import { NamespaceTreeView } from './tree/NamespaceTreeView';
import { TweaksHost } from './tweaks/TweaksHost';
import { useTweaksSet, useTweaks, useTweaksBootstrap } from '../_hooks/useTweaks';
import { readPersistedViewMode, type ViewMode } from './toolbar/ViewModeToggle';
import { deleteKey, listKeys, type ApiKey } from '@/lib/api/translations';
import { useUndoStore } from '../_hooks/useUndoStore';
import { useTranslationsToast } from '../_hooks/useTranslationsToast';
import { useKeyboardShortcuts } from '../_hooks/useKeyboardShortcuts';
import { useAIJobsTracker } from '../_hooks/useAIJobsTracker';

export interface TranslationsClientProps {
  languages: Array<{ code: string; name: string; flag: string | null; isBase: boolean }>;
}

/**
 * Client-only shell for the main `/admin/translations` route. Owns the URL
 * search-param-driven edit panel + every modal mount + the keyboard
 * shortcut bus. Also owns Tweaks state and the missing-translations inventory
 * used by AIChecksMenu.
 */
export function TranslationsClient({ languages }: TranslationsClientProps) {
  const router = useRouter();
  const sp = useSearchParams();
  const toastRef = useTranslationsToast();
  const tToasts = useTranslations('translationManager.toasts');
  const tErrors = useTranslations('translationManager.errors');

  const editKeyId = sp.get('edit');
  const isNew = sp.get('new') === '1';
  const panelOpen = Boolean(editKeyId || isNew);
  const panelKeyId = isNew ? 'new' : editKeyId;

  const [importOpen, setImportOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [historyKeyId, setHistoryKeyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApiKey | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [bulkReviewBatchId, setBulkReviewBatchId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('table');

  // Tweaks state (persisted to localStorage["tm-tweaks-v2"])
  const [tweaksOpen, setTweaksOpen] = useState(false);
  const density = useTweaks((v) => v.density);
  const defaultView = useTweaks((v) => v.defaultView);
  const setTweaks = useTweaksSet();
  useTweaksBootstrap();

  // AI Checks modal state
  const [aiChecksOpen, setAIChecksOpen] = useState(false);
  const [aiChecksInitialTab, setAIChecksInitialTab] = useState<0 | 1 | 2 | 3 | 4 | 5>(0);

  // Missing translations inventory (used by AIChecksMenu)
  const [missingByLang, setMissingByLang] = useState<Record<string, number>>({});
  const [keyIdsMissingAny, setKeyIdsMissingAny] = useState<string[]>([]);

  // Hydrate persisted view mode after mount (SSR fallback to 'table').
  useEffect(() => {
    const persisted = readPersistedViewMode();
    if (persisted === 'table' || persisted === 'tree') {
      setViewMode(persisted);
    }
  }, []);

  // Poll active AI jobs while any are registered in the store.
  useAIJobsTracker();

  // Fetch missing-translations inventory for AIChecksMenu.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await listKeys({ pageSize: 200 });
        if (cancelled) return;
        const byLang: Record<string, number> = {};
        const missingIds = new Set<string>();
        for (const k of res.keys) {
          for (const l of languages) {
            const v = k.values[l.code];
            if (!v?.value) {
              byLang[l.code] = (byLang[l.code] ?? 0) + 1;
              missingIds.add(k.id);
            }
          }
        }
        setMissingByLang(byLang);
        setKeyIdsMissingAny(Array.from(missingIds));
      } catch {
        // ignore — menu still works without preview counts
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [languages]);

  // Cancel any pending undo-delete timer on unmount.
  useEffect(() => () => useUndoStore.getState().cleanup(), []);

  const scheduleDelete = useUndoStore((s) => s.scheduleDelete);

  const openEdit = useCallback(
    (id: string) => {
      const params = new URLSearchParams(sp.toString());
      params.delete('new');
      params.set('edit', id);
      router.replace(`?${params.toString()}`, { scroll: false });
    },
    [router, sp],
  );

  const openNew = useCallback(() => {
    const params = new URLSearchParams(sp.toString());
    params.delete('edit');
    params.set('new', '1');
    router.replace(`?${params.toString()}`, { scroll: false });
  }, [router, sp]);

  const closePanel = useCallback(() => {
    const params = new URLSearchParams(sp.toString());
    params.delete('edit');
    params.delete('new');
    router.replace(`?${params.toString()}`, { scroll: false });
  }, [router, sp]);

  const onDelete = useCallback((key: ApiKey) => {
    setDeleteTarget(key);
  }, []);

  const confirmDelete = useCallback(() => {
    if (!deleteTarget) return;
    scheduleDelete({
      id: deleteTarget.id,
      label: deleteTarget.keyPath,
      commit: async () => {
        try {
          await deleteKey(deleteTarget.id);
          setRefreshTick((tick) => tick + 1);
          toastRef.current?.show({
            severity: 'info',
            summary: tToasts('deleted'),
            detail: deleteTarget.keyPath,
            life: 2500,
          });
        } catch (e) {
          toastRef.current?.show({
            severity: 'error',
            summary: tErrors('deleteFailed'),
            detail: e instanceof Error ? e.message : tErrors('unknown'),
            life: 4000,
          });
        }
      },
    });
    setDeleteTarget(null);
  }, [deleteTarget, scheduleDelete, toastRef, tToasts, tErrors]);

  const onOpenAIChecks = useCallback((tab: 0 | 1 | 2 | 3 | 4 | 5 = 0) => {
    setAIChecksInitialTab(tab);
    setAIChecksOpen(true);
  }, []);

  const onDensityChange = useCallback(
    (d: 'compact' | 'comfortable') => {
      setTweaks({ density: d });
    },
    [setTweaks],
  );

  const onViewModeChange = useCallback(
    (mode: ViewMode) => {
      setViewMode(mode);
    },
    [],
  );

  useKeyboardShortcuts({
    onQuickSearch: () => setSearchOpen(true),
    onNewKey: openNew,
    onEscape: () => {
      if (searchOpen) setSearchOpen(false);
      else if (panelOpen) closePanel();
    },
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <CompletionDashboard
        onFilterClick={(filter) => {
          const params = new URLSearchParams(sp.toString());
          if (filter.startsWith('missing_')) {
            params.set('missingLang', filter.replace('missing_', ''));
          } else if (filter === 'orphaned') {
            params.set('status', 'Orphaned');
          }
          router.replace(`?${params.toString()}`, { scroll: false });
        }}
      />
      <RecentlyEdited onEdit={openEdit} />
      <TranslationsToolbar
        onNewKey={openNew}
        onOpenImport={() => setImportOpen(true)}
        onOpenPublish={() => setPublishOpen(true)}
        languages={languages}
        onBatchReviewReady={(batchId) => setBulkReviewBatchId(batchId)}
        onOpenAIChecks={onOpenAIChecks}
        missingByLang={missingByLang}
        keyIdsMissingAny={keyIdsMissingAny}
        density={density}
        onDensityChange={onDensityChange}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        tweaksOpen={tweaksOpen}
        onTweaksToggle={() => setTweaksOpen((o) => !o)}
      />
      {viewMode === 'tree' ? (
        <NamespaceTreeView key={`tree-${refreshTick}`} languages={languages} onEdit={openEdit} />
      ) : (
        <KeyTable
          key={`tbl-${refreshTick}`}
          languages={languages}
          onEdit={openEdit}
          onDelete={onDelete}
          onHistory={(id) => setHistoryKeyId(id)}
          onBatchReady={(batchId) => setBulkReviewBatchId(batchId)}
        />
      )}

      <EditPanel
        open={panelOpen}
        keyId={panelKeyId}
        languages={languages}
        onClose={closePanel}
        onSaved={() => setRefreshTick((t) => t + 1)}
        onOpenHistory={() => {
          if (panelKeyId && panelKeyId !== 'new') setHistoryKeyId(panelKeyId);
        }}
      />

      <ImportWizard
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onDone={() => setRefreshTick((t) => t + 1)}
        languages={languages}
        onBatchReady={(batchId) => setBulkReviewBatchId(batchId)}
      />
      <DeleteConfirmDialog
        open={Boolean(deleteTarget)}
        label={deleteTarget?.keyPath ?? ''}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
      <QuickSearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelect={openEdit}
      />
      <PublishDialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        onPublished={() => setRefreshTick((t) => t + 1)}
      />
      <KeyHistoryModal
        open={Boolean(historyKeyId)}
        keyId={historyKeyId}
        onClose={() => setHistoryKeyId(null)}
      />
      <AIBulkReviewDialog
        batchId={bulkReviewBatchId}
        onClose={() => setBulkReviewBatchId(null)}
        onApplied={() => setRefreshTick((t) => t + 1)}
      />
      <TweaksHost open={tweaksOpen} onClose={() => setTweaksOpen(false)} />
      <AIChecksModal
        open={aiChecksOpen}
        onClose={() => setAIChecksOpen(false)}
        languages={languages}
        initialTab={aiChecksInitialTab}
      />
      <UndoDeleteToast />
    </div>
  );
}
