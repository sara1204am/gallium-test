'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getLibraryVersions, restoreLibraryVersion, type LibraryItem } from '@/lib/api/library';

function formatBytes(bytes: number) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / k ** i).toFixed(2)) + ' ' + sizes[i];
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
          <div key={i} className="animate-pulse flex items-center justify-between p-3 border border-[var(--lib-border)] rounded-[var(--lib-radius-xl)]">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-[var(--lib-surface-2)] rounded-full" />
              <div className="space-y-2">
                <div className="h-3 bg-[var(--lib-surface-2)] rounded w-24" />
                <div className="h-2 bg-[var(--lib-surface-2)] rounded w-16" />
              </div>
            </div>
            <div className="h-6 bg-[var(--lib-surface-2)] rounded-[var(--lib-radius-md)] w-16" />
          </div>
        ))}
      </div>
    );
  }

  const versions = data?.items || [];
  if (versions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-6 text-center text-[var(--lib-fg-muted)] bg-[var(--lib-surface-2)] rounded-[var(--lib-radius-xl)] border border-dashed border-[var(--lib-border)]">
        <i className="pi pi-history text-2xl mb-2 text-[var(--lib-fg-subtle)]" />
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
          <div key={v.id} className="group relative flex items-center justify-between p-3 bg-[var(--lib-surface)] border border-[var(--lib-border)] hover:border-[var(--lib-accent-border)] rounded-[var(--lib-radius-xl)] transition-all shadow-[var(--lib-shadow)]">
            <div className="flex items-center gap-3 overflow-hidden">
              <div className="w-8 h-8 rounded-full bg-[var(--lib-surface-2)] flex items-center justify-center text-[var(--lib-fg-muted)] font-semibold text-xs shrink-0 border border-[var(--lib-border)]">
                v{v.version}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--lib-fg)] truncate" title={v.fileName}>
                  {v.fileName}
                </p>
                <div className="flex items-center gap-2 text-xs text-[var(--lib-fg-muted)] mt-0.5">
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
              type="button"
              onClick={() => {
                if (confirm('Are you sure you want to restore this version?')) {
                  restoreMutation.mutate(v.id);
                }
              }}
              disabled={restoreMutation.isPending}
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity ml-2 px-3 py-1.5 text-xs font-medium text-[var(--lib-accent)] bg-[var(--lib-accent-surf)] hover:opacity-90 rounded-[var(--lib-radius-md)] disabled:opacity-50"
            >
              {restoreMutation.isPending ? <i className="pi pi-spin pi-spinner" /> : 'Restore'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
