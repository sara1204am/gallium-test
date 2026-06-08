'use client';

import { useCallback, useMemo, useRef } from 'react';
import type { AgentDoneEvent, AgentFailedEvent } from '@ga10/shared';
import { useWebSocket } from '@/hooks/useWebSocket';
import { getCsrfToken } from '@/lib/api/client';
import type { AssistantEngine, AssistantResponse } from './types';

const RESPONSE_TIMEOUT_MS = 45_000;

interface Pending {
  resolve: (r: AssistantResponse) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Real backend engine: POSTs to `/api/ai/agent` and resolves on the WebSocket
 * `agent:done` event (or `agent:failed`/timeout → reject). The worker maps the
 * agent's tool-calls to structured cards, so `agent:done` carries
 * `{ result, cards, citations }` which map straight onto {@link AssistantResponse}.
 * Implements the same {@link AssistantEngine} seam as the simulated engine.
 */
export function useBackendEngine(): AssistantEngine {
  const pending = useRef<Map<string, Pending>>(new Map());

  const settle = useCallback((jobId: string, fn: (p: Pending) => void) => {
    const p = pending.current.get(jobId);
    if (!p) return;
    clearTimeout(p.timer);
    pending.current.delete(jobId);
    fn(p);
  }, []);

  useWebSocket({
    onMessage: useCallback(
      (event: string, payload: unknown) => {
        if (event === 'agent:done') {
          const e = payload as AgentDoneEvent;
          settle(e.jobId, (p) => p.resolve({ text: e.result, cards: e.cards, citations: e.citations }));
        } else if (event === 'agent:failed') {
          const e = payload as AgentFailedEvent;
          settle(e.jobId, (p) => p.reject(new Error(e.error || 'agent_failed')));
        }
      },
      [settle],
    ),
  });

  const respond = useCallback<AssistantEngine['respond']>(
    async ({ text, history }) => {
      const csrf = getCsrfToken();
      const res = await fetch('/api/ai/agent', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        body: JSON.stringify({ message: text, history: history ?? [] }),
      });
      if (!res.ok) throw new Error(`agent_http_${res.status}`);

      const data = (await res.json()) as { cached?: boolean; result?: string; jobId?: string };
      if (data.cached && data.result != null) return { text: data.result };
      if (!data.jobId) throw new Error('agent_no_job');

      const jobId = data.jobId;
      return new Promise<AssistantResponse>((resolve, reject) => {
        const timer = setTimeout(() => settle(jobId, () => reject(new Error('agent_timeout'))), RESPONSE_TIMEOUT_MS);
        pending.current.set(jobId, { resolve, reject, timer });
      });
    },
    [settle],
  );

  return useMemo<AssistantEngine>(() => ({ respond }), [respond]);
}
