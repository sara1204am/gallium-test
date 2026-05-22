'use client';

import { useEffect, useRef, useState } from 'react';
import { getCsrfToken } from '@/lib/api/client';

// REQ-23: debounced autosave hook. Calls PATCH /api/form-engine/draft/[formId]
// at most once every `debounceMs` (default 1500). Always posts the most
// recently seen values; a faster typing burst collapses into a single request.

interface Options {
  formId?: string;
  recordId?: string | null;
  recordModel?: string | null;
  values: Record<string, unknown>;
  enabled?: boolean;
  debounceMs?: number;
}

export interface AutosaveState {
  status: 'idle' | 'saving' | 'saved' | 'error';
  savedAt: string | null;
  error: string | null;
}

export function useFormDraftAutosave({
  formId,
  recordId,
  recordModel,
  values,
  enabled = true,
  debounceMs = 1500,
}: Options): AutosaveState {
  const [state, setState] = useState<AutosaveState>({ status: 'idle', savedAt: null, error: null });
  const latestValuesRef = useRef(values);
  latestValuesRef.current = values;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!enabled || !formId) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void save();
    }, debounceMs);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };

    async function save() {
      try {
        setState((s) => ({ ...s, status: 'saving', error: null }));
        const res = await fetch(`/api/form-engine/draft/${encodeURIComponent(formId!)}`, {
          method: 'PATCH',
          credentials: 'same-origin',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': getCsrfToken() ?? '',
          },
          body: JSON.stringify({
            values: latestValuesRef.current,
            recordId: recordId ?? null,
            recordModel: recordModel ?? null,
          }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
          setState({ status: 'error', savedAt: null, error: body?.error?.code ?? `http_${res.status}` });
          return;
        }
        const data = (await res.json()) as { savedAt: string };
        setState({ status: 'saved', savedAt: data.savedAt, error: null });
      } catch (e) {
        setState({ status: 'error', savedAt: null, error: e instanceof Error ? e.message : 'unknown' });
      }
    }
  }, [formId, recordId, recordModel, enabled, debounceMs, values]);

  return state;
}
