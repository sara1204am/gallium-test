'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useWebSocket } from '@/hooks/useWebSocket';
import { getAnonymizerLogs } from '@/lib/api/anonymizer';

export type JobStatus = 'PENDING' | 'DETECTING' | 'REDACTING' | 'DONE' | 'FAILED';

export interface JobState {
  pct: number;
  status: JobStatus;
  error?: string;
}

/** Derive the visual status purely from progress (used for the local ticker). */
function statusFromPct(pct: number): JobStatus {
  if (pct < 30) return 'DETECTING';
  if (pct < 90) return 'REDACTING';
  return 'REDACTING';
}

interface StartOpts {
  jobId: string;
  onDone?: () => void;
  onFail?: (error: string) => void;
}

/**
 * Tracks a single anonymizer job. WebSocket `job:progress`/`job:done`/`job:failed`
 * events drive the real state; a local ticker keeps the bar moving smoothly to
 * ~90% while waiting. If no WS endpoint is configured, it polls the audit log to
 * resolve the final status — it never fabricates a DONE state.
 */
export function useAnonymizerJob() {
  const [job, setJob] = useState<JobState | null>(null);
  const jobIdRef = useRef<string | null>(null);
  const optsRef = useRef<StartOpts | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const finishedRef = useRef(false);

  const stopTimers = useCallback(() => {
    if (tickRef.current) clearInterval(tickRef.current);
    if (pollRef.current) clearInterval(pollRef.current);
    tickRef.current = null;
    pollRef.current = null;
  }, []);

  const finishDone = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    stopTimers();
    setJob({ pct: 100, status: 'DONE' });
    optsRef.current?.onDone?.();
  }, [stopTimers]);

  const finishFail = useCallback(
    (error: string) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      stopTimers();
      setJob({ pct: 100, status: 'FAILED', error });
      optsRef.current?.onFail?.(error);
    },
    [stopTimers],
  );

  useWebSocket({
    onMessage: (event, payload) => {
      const p = payload as { jobId?: string; queue?: string; progress?: number; error?: string } | null;
      if (!p || p.queue !== 'anonymizer' || !jobIdRef.current || p.jobId !== jobIdRef.current) return;
      if (event === 'job:progress' && typeof p.progress === 'number') {
        setJob((prev) =>
          prev && !finishedRef.current
            ? { pct: Math.max(prev.pct, p.progress!), status: statusFromPct(p.progress!) }
            : prev,
        );
      } else if (event === 'job:done') {
        finishDone();
      } else if (event === 'job:failed') {
        finishFail(p.error ?? 'redact_error');
      }
    },
  });

  const start = useCallback(
    (opts: StartOpts) => {
      stopTimers();
      finishedRef.current = false;
      jobIdRef.current = opts.jobId;
      optsRef.current = opts;
      setJob({ pct: 0, status: 'PENDING' });

      // Local visual ticker — advances to 90% then waits for the real result.
      tickRef.current = setInterval(() => {
        setJob((prev) => {
          if (!prev || finishedRef.current || prev.pct >= 90) return prev;
          const pct = Math.min(90, prev.pct + 6 + Math.random() * 8);
          return { pct, status: pct < 10 ? 'PENDING' : statusFromPct(pct) };
        });
      }, 300);

      // Poll the audit log as a safety net. WebSocket job:done/failed finalizes
      // immediately when it arrives; this guarantees the UI still resolves if WS
      // is unavailable or the push is missed (also covers a dropped connection).
      const intervalMs = process.env.NEXT_PUBLIC_WS_URL ? 2500 : 1000;
      let attempts = 0;
      pollRef.current = setInterval(() => {
        attempts += 1;
        void getAnonymizerLogs({ limit: 10 })
          .then(({ items }) => {
            const row = items.find((r) => r.jobId === opts.jobId);
            if (row?.status === 'DONE') finishDone();
            else if (row?.status === 'FAILED') finishFail(row.error ?? 'redact_error');
          })
          .catch(() => {});
        if (attempts > 40) stopTimers();
      }, intervalMs);
    },
    [finishDone, finishFail, stopTimers],
  );

  const reset = useCallback(() => {
    stopTimers();
    finishedRef.current = false;
    jobIdRef.current = null;
    optsRef.current = null;
    setJob(null);
  }, [stopTimers]);

  useEffect(() => () => stopTimers(), [stopTimers]);

  return { job, start, reset };
}
