'use client';

/**
 * Poll all active AI jobs every 1.5s. When a job transitions to `completed`
 * call its `onDone` callback (used to open the bulk-review modal) and remove
 * it from the store. Processes jobs with concurrency limited to 3.
 */
import { useEffect } from 'react';
import { aiGetJob } from '@/lib/api/translations';
import { useAIJobsStore } from './useAIJobsStore';

const POLL_INTERVAL_MS = 1500;
const TERMINAL_STATES = new Set(['completed', 'failed']);
const MAX_CONCURRENCY = 3;

export function useAIJobsTracker(): void {
  const jobs = useAIJobsStore((s) => s.jobs);
  const update = useAIJobsStore((s) => s.update);
  const finish = useAIJobsStore((s) => s.finish);

  useEffect(() => {
    if (Object.keys(jobs).length === 0) return;
    let cancelled = false;
    const interval = setInterval(() => {
      void (async () => {
        const ids = Object.keys(useAIJobsStore.getState().jobs);
        for (let i = 0; i < ids.length; i += MAX_CONCURRENCY) {
          const batch = ids.slice(i, i + MAX_CONCURRENCY);
          await Promise.all(
            batch.map(async (jobId) => {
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
            }),
          );
          if (cancelled) return;
        }
      })();
    }, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [jobs, update, finish]);
}
