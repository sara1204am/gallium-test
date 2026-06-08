'use client';

import { useEffect, useRef, useState } from 'react';
import { useWebSocket } from './useWebSocket';

export interface ValidateProgress {
  jobId: string;
  processed: number;
  total: number;
  percent: number;
}

export interface ValidateDone {
  jobId: string;
  result?: unknown;
  error?: string;
}

export interface ValidationState {
  progress: ValidateProgress | null;
  done: ValidateDone | null;
  error: string | null;
  connected: boolean;
}

export function useImportValidateJob(jobId: string | null): ValidationState {
  const [state, setState] = useState<ValidationState>({
    progress: null,
    done: null,
    error: null,
    connected: false,
  });
  const matchedRef = useRef<string | null>(null);
  matchedRef.current = jobId;

  const { status } = useWebSocket({
    onMessage: (event, payload) => {
      if (event === 'validate:progress') {
        const p = payload as ValidateProgress;
        if (p.jobId === matchedRef.current) {
          setState((s) => ({ ...s, progress: p, error: null }));
        }
      } else if (event === 'validate:done' || event === 'job:done') {
        const d = payload as ValidateDone;
        if (d.jobId === matchedRef.current) {
          setState((s) => ({ ...s, done: d, error: d.error ?? null }));
        }
      } else if (event === 'validate:error' || event === 'job:error') {
        const e = payload as { jobId: string; error: string };
        if (e.jobId === matchedRef.current) {
          setState((s) => ({ ...s, error: e.error }));
        }
      }
    },
  });

  useEffect(() => {
    setState({ progress: null, done: null, error: null, connected: false });
  }, [jobId]);

  return { ...state, connected: status === 'connected' };
}
