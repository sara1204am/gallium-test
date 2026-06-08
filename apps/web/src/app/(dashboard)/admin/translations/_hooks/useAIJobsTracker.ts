'use client';

/**
 * Poll all active AI jobs every 1.5s. When a job transitions to `completed`
 * call its `onDone` callback (used to open the bulk-review modal) and remove
 * it from the store.
 */
import { useEffect } from 'react';
import { aiGetJob } from '@/lib/api/translations';
import { useAIJobsStore } from './useAIJobsStore';

const POLL_INTERVAL_MS = 1500;
const TERMINAL_STATES = new Set(['completed', 'failed']);

export function useAIJobsTracker(): void {
  const jobs = useAIJobsStore((s) => s.jobs);
  const update = useAIJobsStore((s) => s.update);
  const finish = useAIJobsStore((s) => s.finish);

  useEffect(() => {
    const ids = Object.keys(jobs);
    if (ids.length === 0) return;
    let cancelled = false;
    const interval = setInterval(() => {
      void (async () => {
        for (const jobId of ids) {
          try {
            const status = await aiGetJob(jobId);
            if (cancelled) return;
            update(jobId, {
              state: status.state,
              progress: status.progress,
              batchId: status.batchId,
            });
            if (TERMINAL_STATES.has(status.state)) {
              const entry = useAIJobsStore.getState().jobs[jobId];
              if (entry?.onDone) entry.onDone(status.batchId);
              finish(jobId);
            }
          } catch {
            // Swallow errors — try again next tick.
          }
        }
      })();
    }, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [jobs, update, finish]);
}
