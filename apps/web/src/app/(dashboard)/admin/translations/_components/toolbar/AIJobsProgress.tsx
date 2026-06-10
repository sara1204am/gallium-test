'use client';

/**
 * Slim progress bar shown in the toolbar while ANY AI job is active.
 * Polls each job's status via `useAIJobsTracker` (parent enables it).
 */
import { ProgressBar } from 'primereact/progressbar';
import { useShallow } from 'zustand/react/shallow';
import { selectActiveJobs, useAIJobsStore } from '../../_hooks/useAIJobsStore';
import { Icon } from '../ui';

export function AIJobsProgress() {
  // `selectActiveJobs` returns a fresh array each call; `useShallow` compares
  // element-wise so the snapshot is stable when jobs are unchanged (zustand v5
  // uses Object.is by default, which would otherwise loop infinitely).
  const jobs = useAIJobsStore(useShallow(selectActiveJobs));
  const first = jobs[0];
  if (!first) return null;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '5px 11px',
        background: 'var(--tm-ai-light)',
        border: '1px solid var(--tm-ai-light)',
        borderRadius: 'var(--tm-r)',
        fontFamily: 'var(--tm-font)',
      }}
    >
      <Icon name="sparkles" size={13} color="var(--tm-ai)" />
      <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-ai)', minWidth: 130 }}>
        {first.label}
        {jobs.length > 1 ? ` (+${jobs.length - 1})` : ''}
      </span>
      <div style={{ flex: 1, minWidth: 120, maxWidth: 220 }}>
        <ProgressBar value={first.progress} showValue={false} style={{ height: 6 }} />
      </div>
    </div>
  );
}
