'use client';

import { type LibraryItem } from '@/lib/api/library';

export function LibraryAIPanel({ item }: { item: LibraryItem }) {
  if (item.scanStatus === 'PENDING') {
    return (
      <div className="space-y-6">
        <div className="animate-pulse flex gap-3">
          <div className="w-8 h-8 bg-indigo-100 dark:bg-indigo-900/30 rounded-full shrink-0" />
          <div className="flex-1 space-y-3 py-1">
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4" />
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/2" />
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-5/6" />
          </div>
        </div>
      </div>
    );
  }

  if (!item.aiSummary && !item.aiTranscript) {
    return (
      <div className="flex flex-col items-center justify-center py-6 text-center text-gray-500 dark:text-gray-400">
        <div className="w-12 h-12 bg-gray-50 dark:bg-gray-800 rounded-full flex items-center justify-center mb-3 text-xl">
          <i className="pi pi-sparkles" />
        </div>
        <p className="text-sm">No AI insights generated yet.</p>
        <p className="text-xs mt-1 text-gray-400">Insights are automatically generated for supported formats.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {item.aiSummary && (
        <div className="relative pl-4 border-l-2 border-indigo-500">
          <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mb-2 flex items-center gap-2">
            <i className="pi pi-align-left" /> Summary
          </h4>
          <div className="prose prose-sm dark:prose-invert max-w-none text-gray-700 dark:text-gray-300">
            {item.aiSummary}
          </div>
        </div>
      )}

      {item.aiTranscript && (
        <div className="relative pl-4 border-l-2 border-emerald-500">
          <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-2 flex items-center gap-2">
            <i className="pi pi-wave-pulse" /> Transcript
          </h4>
          <div className="prose prose-sm dark:prose-invert max-w-none text-gray-700 dark:text-gray-300 max-h-64 overflow-y-auto pr-2 custom-scrollbar">
            {item.aiTranscript}
          </div>
        </div>
      )}
    </div>
  );
}
