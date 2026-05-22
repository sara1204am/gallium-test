'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { BulkResult, LibraryItem, LibraryStatus } from '@/lib/api/library';
import { LibraryTagPickerDialog } from '@/components/library/LibraryTagPickerDialog';

const BULK_CAP = 50;

interface Props {
  selectedIds: string[];
  selectedRows: LibraryItem[];
  busy: boolean;
  onPublish: (eligibleIds: string[]) => Promise<BulkResult>;
  onArchive: (eligibleIds: string[]) => Promise<BulkResult>;
  onTag: (ids: string[], tags: string[]) => Promise<BulkResult>;
  onExportCsv: (rows: LibraryItem[]) => void;
  onClear: () => void;
}

interface ResultState {
  result: BulkResult;
  skipped: number;
}

function eligibleForPublish(rows: LibraryItem[]): LibraryItem[] {
  return rows.filter((r) => (r.status as LibraryStatus) === 'draft');
}

function eligibleForArchive(rows: LibraryItem[]): LibraryItem[] {
  return rows.filter((r) => (r.status as LibraryStatus) !== 'archived');
}

export function LibraryBulkToolbar({
  selectedIds,
  selectedRows,
  busy,
  onPublish,
  onArchive,
  onTag,
  onExportCsv,
  onClear,
}: Props) {
  const t = useTranslations('dashboardPages.library');
  const [tagDialogOpen, setTagDialogOpen] = useState(false);
  const [resultState, setResultState] = useState<ResultState | null>(null);

  const count = selectedIds.length;
  const overCap = count > BULK_CAP;
  const disabled = busy || overCap;

  async function handlePublish() {
    const eligible = eligibleForPublish(selectedRows);
    const skipped = selectedRows.length - eligible.length;
    const result = await onPublish(eligible.map((r) => r.id));
    result.skipped += skipped;
    setResultState({ result, skipped: result.skipped });
  }

  async function handleArchive() {
    const eligible = eligibleForArchive(selectedRows);
    const skipped = selectedRows.length - eligible.length;
    const result = await onArchive(eligible.map((r) => r.id));
    result.skipped += skipped;
    setResultState({ result, skipped: result.skipped });
  }

  async function handleTagConfirm(tags: string[]) {
    setTagDialogOpen(false);
    if (tags.length === 0) return;
    const result = await onTag(selectedIds, tags);
    setResultState({ result, skipped: result.skipped });
  }

  if (count === 0) return null;

  return (
    <>
      <div className="flex items-center flex-wrap gap-2.5 px-4 py-2.5 mb-3 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 rounded-xl">
        {/* Count badge */}
        <span className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">
          {t('bulk.selected', { count })}
        </span>

        {/* Cap warning */}
        {overCap && (
          <span className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 px-2.5 py-1 rounded-full">
            <i className="pi pi-exclamation-triangle" />
            {t('bulk.capWarning')}
          </span>
        )}

        {/* Action buttons */}
        <div className="flex gap-2 ml-1">
          <button
            type="button"
            onClick={handlePublish}
            disabled={disabled}
            className="px-3 py-1.5 text-xs font-medium text-white bg-green-600 hover:bg-green-700 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {busy ? <i className="pi pi-spin pi-spinner mr-1" /> : null}
            {t('bulk.publish')}
          </button>
          <button
            type="button"
            onClick={handleArchive}
            disabled={disabled}
            className="px-3 py-1.5 text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 dark:text-amber-300 dark:bg-amber-900/30 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-700 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {t('bulk.archive')}
          </button>
          <button
            type="button"
            onClick={() => setTagDialogOpen(true)}
            disabled={disabled}
            className="px-3 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-white dark:bg-gray-800 border border-indigo-200 dark:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {t('bulk.tag')}
          </button>
          <button
            type="button"
            onClick={() => onExportCsv(selectedRows)}
            disabled={busy}
            className="px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {t('bulk.exportCsv')}
          </button>
        </div>

        {/* Clear selection */}
        <button
          type="button"
          onClick={onClear}
          className="ml-auto text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors"
        >
          {t('bulk.clear')}
        </button>
      </div>

      {/* Tag picker dialog */}
      <LibraryTagPickerDialog
        visible={tagDialogOpen}
        onConfirm={handleTagConfirm}
        onCancel={() => setTagDialogOpen(false)}
      />

      {/* Result dialog */}
      {resultState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/40" onClick={() => setResultState(null)} aria-hidden="true" />
          <div className="relative z-10 bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 p-6 w-full max-w-sm mx-4">
            <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100 mb-4">
              {t('bulk.result.title')}
            </h2>
            <div className="space-y-2 text-sm">
              {resultState.result.updated > 0 && (
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                  <i className="pi pi-check-circle" />
                  {t('bulk.result.updated', { count: resultState.result.updated })}
                </div>
              )}
              {resultState.result.skipped > 0 && (
                <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                  <i className="pi pi-info-circle" />
                  {t('bulk.result.skipped', { count: resultState.result.skipped })}
                </div>
              )}
              {resultState.result.failed.length > 0 && (
                <div className="flex flex-col gap-1 text-red-700 dark:text-red-400">
                  <div className="flex items-center gap-2">
                    <i className="pi pi-times-circle" />
                    {t('bulk.result.failed', { count: resultState.result.failed.length })}
                  </div>
                  <ul className="ml-6 text-xs text-red-500 dark:text-red-400 space-y-0.5">
                    {resultState.result.failed.map((f) => (
                      <li key={f.id}>{f.id}: {f.error}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setResultState(null)}
                className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
              >
                {t('bulk.result.close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
