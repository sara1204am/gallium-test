'use client';

import { useEffect, useRef, useState } from 'react';
import { useWebSocket } from './useWebSocket';

export interface JobProgress {
  jobId: string;
  processed: number;
  total: number;
  percent: number;
  rate?: number;
  etaSeconds?: number;
}

export interface JobDone {
  jobId: string;
  result?: unknown;
  error?: string;
}

export interface ExecutionState {
  progress: JobProgress | null;
  done: JobDone | null;
  error: string | null;
  connected: boolean;
}

export function useImportExecution(jobId: string | null): ExecutionState {
  const [state, setState] = useState<ExecutionState>({
    progress: null,
    done: null,
    error: null,
    connected: false,
  });
  const matchedRef = useRef<string | null>(null);
  matchedRef.current = jobId;

  const { connected, status } = useWebSocket({
    onMessage: (event, payload) => {
      if (event === 'job:progress') {
        const p = payload as JobProgress;
        if (p.jobId === matchedRef.current) {
          setState((s) => ({ ...s, progress: p, error: null }));
        }
      } else if (event === 'job:done') {
        const d = payload as JobDone;
        if (d.jobId === matchedRef.current) {
          setState((s) => ({ ...s, done: d, error: d.error ?? null }));
        }
      } else if (event === 'job:error') {
        const e = payload as { jobId: string; error: string };
        if (e.jobId === matchedRef.current) {
          setState((s) => ({ ...s, error: e.error }));
        }
      }
    },
  });

  useEffect(() => {
    setState({ progress: null, done: null, error: null, connected });
  }, [jobId]); // eslint-disable-line react-hooks/exhaustive-deps

  return { ...state, connected: status === 'connected' };
}
