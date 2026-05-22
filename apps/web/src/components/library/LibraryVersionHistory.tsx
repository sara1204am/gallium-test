'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getLibraryVersions, restoreLibraryVersion, type LibraryItem } from '@/lib/api/library';

function formatBytes(bytes: number) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export function LibraryVersionHistory({ item }: { item: LibraryItem }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['library', item.id, 'versions'],
    queryFn: () => getLibraryVersions(item.id),
  });

  const restoreMutation = useMutation({
    mutationFn: (versionId: string) => restoreLibraryVersion(item.id, versionId),
    onSuccess: (updatedItem) => {
      queryClient.setQueryData(['library', item.id], updatedItem);
      queryClient.invalidateQueries({ queryKey: ['library', item.id, 'versions'] });
      setError(null);
    },
    onError: (err: any) => {
      setError(err.message || 'Restore failed');
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2].map(i => (
          <div key={i} className="animate-pulse flex items-center justify-between p-3 border border-gray-100 dark:border-gray-800 rounded-xl">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-gray-200 dark:bg-gray-800 rounded-full" />
              <div className="space-y-2">
                <div className="h-3 bg-gray-200 dark:bg-gray-800 rounded w-24" />
                <div className="h-2 bg-gray-200 dark:bg-gray-800 rounded w-16" />
              </div>
            </div>
            <div className="h-6 bg-gray-200 dark:bg-gray-800 rounded-md w-16" />
          </div>
        ))}
      </div>
    );
  }

  const versions = data?.items || [];
  if (versions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-6 text-center text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-dashed border-gray-200 dark:border-gray-700">
        <i className="pi pi-history text-2xl mb-2 text-gray-400" />
        <p className="text-sm font-medium">No previous versions</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="p-3 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded-lg border border-red-200 dark:border-red-800 flex items-center gap-2">
          <i className="pi pi-exclamation-circle" /> {error}
        </div>
      )}
      
      <div className="space-y-2 max-h-80 overflow-y-auto pr-1 custom-scrollbar">
        {versions.map((v: any, index: number) => (
          <div key={v.id} className="group relative flex items-center justify-between p-3 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-600 rounded-xl transition-all shadow-sm">
            <div className="flex items-center gap-3 overflow-hidden">
              <div className="w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-500 dark:text-gray-400 font-semibold text-xs shrink-0 border border-gray-200 dark:border-gray-700">
                v{v.version}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate" title={v.fileName}>
                  {v.fileName}
                </p>
                <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  <span>{formatBytes(v.fileSize)}</span>
                  <span>•</span>
                  <span>{new Date(v.replacedAt).toLocaleDateString()}</span>
                  {v.replacedBy && (
                    <>
                      <span>•</span>
                      <span className="truncate max-w-[120px]" title={v.replacedBy}>{v.replacedBy}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
            
            <button
              onClick={() => {
                if (confirm('Are you sure you want to restore this version?')) {
                  restoreMutation.mutate(v.id);
                }
              }}
              disabled={restoreMutation.isPending}
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity ml-2 px-3 py-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-md disabled:opacity-50"
            >
              {restoreMutation.isPending ? <i className="pi pi-spin pi-spinner" /> : 'Restore'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
