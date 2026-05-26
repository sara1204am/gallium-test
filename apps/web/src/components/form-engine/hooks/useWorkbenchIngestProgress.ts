'use client';

// Form Engine — Workbench live ingest progress (Phase 8b).
//
// Subscribes to the `form-engine:analyze:*` / `form-engine:translate:*` WS
// events (raw `ws`, wire format `{ event, payload }`) via the shared
// `useWebSocket` hook and exposes a per-workbench-form progress map. The
// Workbench renders live progress from this map while a form is analyzing; on
// `:done` / `:error` it invalidates the workbench-forms queries so the
// authoritative DB state (status / detected metadata / field count) is pulled.
//
// CLIENT FILE: imports nothing from `src/server/*`.

import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type {
  FormEngineAnalyzeProgressEvent,
  FormEngineAnalyzeDoneEvent,
  FormEngineAnalyzeErrorEvent,
  FormEngineTranslateProgressEvent,
  FormEngineTranslateDoneEvent,
  FormEngineTranslateErrorEvent,
  WorkbenchIngestStatus,
} from '@ga10/shared';
import { useWebSocket } from '@/hooks/useWebSocket';
import { formEngineKeys } from './useFormEngine';

/** Live progress state for a single workbench form's analyze run. */
export interface IngestProgress {
  /** 0-100 progress percentage from the worker. */
  progress: number;
  /** Coarse stage label (extracting | calling_ai | validating | persisting). */
  stage: string;
  /** Lifecycle status as reported by the latest progress event. */
  status: WorkbenchIngestStatus;
  /** Set when the latest event was an error. */
  error?: string;
}

export interface UseWorkbenchIngestProgressResult {
  /** Per-workbench-form-id live progress (only forms with an active run). */
  progressById: Record<string, IngestProgress>;
}

interface Options {
  /** Fired on `form-engine:analyze:done` so the screen can toast. */
  onAnalyzeDone?: (e: FormEngineAnalyzeDoneEvent) => void;
  /** Fired on `form-engine:analyze:error`. */
  onAnalyzeError?: (e: FormEngineAnalyzeErrorEvent) => void;
  /** Fired on `form-engine:translate:done`. */
  onTranslateDone?: (e: FormEngineTranslateDoneEvent) => void;
  /** Fired on `form-engine:translate:error`. */
  onTranslateError?: (e: FormEngineTranslateErrorEvent) => void;
}

export function useWorkbenchIngestProgress(
  options?: Options,
): UseWorkbenchIngestProgressResult {
  const qc = useQueryClient();
  const [progressById, setProgressById] = useState<Record<string, IngestProgress>>({});

  const optsRef = useRef(options);
  optsRef.current = options;

  const invalidateForms = useCallback(() => {
    void qc.invalidateQueries({
      queryKey: [...formEngineKeys.all, 'workbench-forms'],
    });
  }, [qc]);

  const clearForm = useCallback((workbenchFormId: string) => {
    setProgressById((prev) => {
      if (!(workbenchFormId in prev)) return prev;
      const next = { ...prev };
      delete next[workbenchFormId];
      return next;
    });
  }, []);

  const handleMessage = useCallback(
    (event: string, payload: unknown) => {
      switch (event) {
        case 'form-engine:analyze:progress': {
          const p = payload as FormEngineAnalyzeProgressEvent;
          setProgressById((prev) => ({
            ...prev,
            [p.workbenchFormId]: {
              progress: p.progress,
              stage: p.stage,
              status: p.status,
            },
          }));
          break;
        }
        case 'form-engine:analyze:done': {
          const p = payload as FormEngineAnalyzeDoneEvent;
          clearForm(p.workbenchFormId);
          invalidateForms();
          optsRef.current?.onAnalyzeDone?.(p);
          break;
        }
        case 'form-engine:analyze:error': {
          const p = payload as FormEngineAnalyzeErrorEvent;
          setProgressById((prev) => ({
            ...prev,
            [p.workbenchFormId]: {
              progress: prev[p.workbenchFormId]?.progress ?? 0,
              stage: 'failed',
              status: 'uploaded',
              error: p.error,
            },
          }));
          invalidateForms();
          optsRef.current?.onAnalyzeError?.(p);
          break;
        }
        case 'form-engine:translate:progress': {
          // Translate progress reuses the same map (keyed by form id) so the
          // detail panel can show a single "working" indicator.
          const p = payload as FormEngineTranslateProgressEvent;
          setProgressById((prev) => ({
            ...prev,
            [p.workbenchFormId]: {
              progress: p.progress,
              stage: p.stage,
              status: prev[p.workbenchFormId]?.status ?? 'ready',
            },
          }));
          break;
        }
        case 'form-engine:translate:done': {
          const p = payload as FormEngineTranslateDoneEvent;
          clearForm(p.workbenchFormId);
          invalidateForms();
          optsRef.current?.onTranslateDone?.(p);
          break;
        }
        case 'form-engine:translate:error': {
          const p = payload as FormEngineTranslateErrorEvent;
          clearForm(p.workbenchFormId);
          optsRef.current?.onTranslateError?.(p);
          break;
        }
        default:
          break;
      }
    },
    [clearForm, invalidateForms],
  );

  useWebSocket({ onMessage: handleMessage });

  return { progressById };
}
