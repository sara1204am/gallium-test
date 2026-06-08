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
import { DocsSidebar } from './modals/DocsSidebar';
import { DeleteConfirmDialog } from './modals/DeleteConfirmDialog';
import { QuickSearchDialog } from './modals/QuickSearchDialog';
import { PublishDialog } from './modals/PublishDialog';
import { KeyHistoryModal } from './modals/KeyHistoryModal';
import { AIBulkReviewDialog } from './modals/AIBulkReviewDialog';
import { ReviewCandidatesWizard } from './shared/ReviewCandidatesWizard';
import { ToneConsistencyDialog } from './tone/ToneConsistencyDialog';
import { NamespaceTreeView } from './tree/NamespaceTreeView';
import { readPersistedViewMode, type ViewMode } from './toolbar/ViewModeToggle';
import { deleteKey, listAIReports, type ApiKey } from '@/lib/api/translations';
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
 * shortcut bus.
 */
export function TranslationsClient({ languages }: TranslationsClientProps) {
  const router = useRouter();
  const sp = useSearchParams();
  const toastRef = useTranslationsToast();
  const tToasts = useTranslations('translationManager.toasts');
  const tErrors = useTranslations('translationManager.errors');

  // Edit panel is URL-driven: ?edit=<id> or ?new=1.
  const editKeyId = sp.get('edit');
  const isNew = sp.get('new') === '1';
  const panelOpen = Boolean(editKeyId || isNew);
  const panelKeyId = isNew ? 'new' : editKeyId;

  const [importOpen, setImportOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [historyKeyId, setHistoryKeyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApiKey | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [bulkReviewBatchId, setBulkReviewBatchId] = useState<string | null>(null);
  const [sharedReviewBatchId, setSharedReviewBatchId] = useState<string | null>(null);
  const [toneReportId, setToneReportId] = useState<string | null>(null);
  const [toneLang, setToneLang] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('table');

  // Hydrate the persisted view mode after mount (SSR fallback to 'table').
  useEffect(() => {
    setViewMode(readPersistedViewMode());
  }, []);

  // Listen for the wizard's `tm:open-docs` event.
  useEffect(() => {
    const onOpenDocs = () => setDocsOpen(true);
    window.addEventListener('tm:open-docs', onOpenDocs);
    return () => window.removeEventListener('tm:open-docs', onOpenDocs);
  }, []);

  // Resolve the latest tone report for a lang and open the dialog.
  const openToneDialogForLang = useCallback(async (lang: string) => {
    try {
      const res = await listAIReports();
      const match = res.reports.find((r) => r.checkType === `tone:${lang}`);
      if (match) {
        setToneReportId(match.id);
        setToneLang(lang);
      } else {
        toastRef.current?.show({
          severity: 'warn',
          summary: tToasts('toneReportMissing'),
          detail: tToasts('toneReportMissingDetail', { lang }),
          life: 3500,
        });
      }
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: tErrors('loadFailed'),
        detail: e instanceof Error ? e.message : tErrors('unknown'),
        life: 4000,
      });
    }
  }, [toastRef, tToasts, tErrors]);

  // Poll active AI jobs while any are registered in the store (toolbar shows
  // a progress bar; on completion the `onDone` callback opens the modal).
  useAIJobsTracker();

  // Cancel any pending undo-delete timer when the component unmounts
  // (otherwise the commit fires after navigation).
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

  const onDelete = useCallback(
    (key: ApiKey) => {
      setDeleteTarget(key);
    },
    [],
  );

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
        onOpenDocs={() => setDocsOpen(true)}
        onOpenPublish={() => setPublishOpen(true)}
        languages={languages}
        onBatchReviewReady={(batchId) => setBulkReviewBatchId(batchId)}
        onSharedReviewReady={(batchId) => setSharedReviewBatchId(batchId)}
        onToneReady={(lang) => void openToneDialogForLang(lang)}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />
      {viewMode === 'tree' ? (
        <NamespaceTreeView
          key={`tree-${refreshTick}`}
          languages={languages}
          onEdit={openEdit}
        />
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
      />

      <ImportWizard
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onDone={() => setRefreshTick((t) => t + 1)}
        languages={languages}
        onBatchReady={(batchId) => setBulkReviewBatchId(batchId)}
      />
      <DocsSidebar open={docsOpen} onClose={() => setDocsOpen(false)} />
      <DeleteConfirmDialog
        open={Boolean(deleteTarget)}
        label={deleteTarget?.keyPath ?? ''}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
      <QuickSearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} onSelect={openEdit} />
      <PublishDialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        onPublished={() => setRefreshTick((t) => t + 1)}
      />
      <KeyHistoryModal open={Boolean(historyKeyId)} keyId={historyKeyId} onClose={() => setHistoryKeyId(null)} />
      <AIBulkReviewDialog
        batchId={bulkReviewBatchId}
        onClose={() => setBulkReviewBatchId(null)}
        onApplied={() => setRefreshTick((t) => t + 1)}
      />
      <ReviewCandidatesWizard
        batchId={sharedReviewBatchId}
        onClose={() => setSharedReviewBatchId(null)}
        onApplied={() => setRefreshTick((t) => t + 1)}
      />
      <ToneConsistencyDialog
        reportId={toneReportId}
        lang={toneLang ?? undefined}
        onClose={() => {
          setToneReportId(null);
          setToneLang(null);
        }}
      />
      <UndoDeleteToast />
    </div>
  );
}
