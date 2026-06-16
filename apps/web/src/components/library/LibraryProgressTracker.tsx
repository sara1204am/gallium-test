'use client';

import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { saveLibraryProgress, getLibraryProgress, type LibraryItem } from '@/lib/api/library';

export function LibraryProgressTracker({ item }: { item: LibraryItem }) {
  const { data: progressData } = useQuery({
    queryKey: ['library', item.id, 'progress'],
    queryFn: () => getLibraryProgress(item.id),
    staleTime: 60_000,
  });

  const [progress, setProgress] = useState(0);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (progressData?.progressPct !== undefined) {
      setProgress(progressData.progressPct);
    }
  }, [progressData?.progressPct]);

  // For link/document types, simulate engagement after a few seconds
  useEffect(() => {
    if (!['link', 'document'].includes(item.type)) return;
    if (progress > 0) return;
    const t = setTimeout(() => setProgress(50), 3000);
    return () => clearTimeout(t);
  }, [item.type, progress]);

  const handleSaveProgress = async (pct: number) => {
    setProgress(pct);
    try {
      await saveLibraryProgress(item.id, { progressPct: pct, lastPosition: { timestamp: Date.now() } });
      setSaved(true);
    } catch {
      // Non-blocking
    }
  };

  return (
    <div className="bg-[var(--lib-surface)] border border-[var(--lib-border)] rounded-[var(--lib-radius-xl)] p-5 shadow-[var(--lib-shadow)] space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="text-sm font-semibold text-[var(--lib-fg)] flex items-center gap-2">
          <i className="pi pi-chart-line text-[var(--lib-accent)]" /> Your Progress
        </h3>
        <span className="text-sm font-medium text-[var(--lib-fg-muted)]">{progress}%</span>
      </div>

      <div className="w-full h-2.5 bg-[var(--lib-surface-2)] rounded-full overflow-hidden">
        <div
          className="h-full bg-[var(--lib-accent)] rounded-full transition-all duration-1000 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="flex justify-between items-center pt-1">
        {progress === 100 ? (
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-600 dark:text-emerald-400">
            <i className="pi pi-check-circle" /> Completed
            {saved && <span className="text-xs text-[var(--lib-fg-subtle)] font-normal ml-2">(Saved)</span>}
          </div>
        ) : (
          <p className="text-xs text-[var(--lib-fg-muted)]">
            {progress > 0 ? "You're making great progress." : 'Start exploring this item to track progress.'}
          </p>
        )}

        {progress < 100 && (
          <button
            type="button"
            onClick={() => handleSaveProgress(100)}
            className="text-sm font-medium text-[var(--lib-accent)] hover:opacity-90 transition-colors bg-[var(--lib-accent-surf)] px-3 py-1.5 rounded-[var(--lib-radius-lg)]"
          >
            Mark as Complete
          </button>
        )}
      </div>
    </div>
  );
}
