'use client';

import { useCallback, useRef, useState } from 'react';
import type { AgentDoneEvent, AgentFailedEvent, AgentHitlRequiredEvent } from '@ga10/shared/types/ws-events';
import { useWebSocket } from './useWebSocket';

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: { name: string; args: Record<string, unknown>; result: string }[];
  loading?: boolean;
}

export interface HitlState {
  event: AgentHitlRequiredEvent;
  jobId: string;
}

interface UseAIAgentReturn {
  messages: AgentMessage[];
  loading: boolean;
  hitlPending: HitlState | null;
  sendMessage: (text: string) => Promise<void>;
  confirmHitl: () => Promise<void>;
  cancelHitl: () => void;
}

function readCsrf(): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'zn45_csrf') return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function postAgent(body: Record<string, unknown>): Promise<Response> {
  const csrf = readCsrf();
  return fetch('/api/ai/agent', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(csrf ? { 'x-csrf-token': csrf } : {}),
    },
    body: JSON.stringify(body),
  });
}

export function useAIAgent(): UseAIAgentReturn {
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [hitlPending, setHitlPending] = useState<HitlState | null>(null);
  const pendingJobRef = useRef<string | null>(null);

  const addLoadingMessage = useCallback(() => {
    const id = crypto.randomUUID();
    setMessages((prev) => [...prev, { id, role: 'assistant', content: '', loading: true }]);
    return id;
  }, []);

  const resolveLoading = useCallback(
    (id: string, content: string, toolCalls?: AgentMessage['toolCalls']) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, content, toolCalls, loading: false } : m)),
      );
    },
    [],
  );

  const removeLoading = useCallback((id: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const { lastMessage } = useWebSocket({
    onMessage: useCallback(
      (event: string, payload: unknown) => {
        if (event === 'agent:done') {
          const e = payload as AgentDoneEvent;
          setLoading(false);
          pendingJobRef.current = null;
          setMessages((prev) => {
            const idx = prev.findIndex((m) => m.loading);
            if (idx === -1) {
              return [
                ...prev,
                {
                  id: crypto.randomUUID(),
                  role: 'assistant',
                  content: e.result,
                  toolCalls: e.toolCalls,
                },
              ];
            }
            return prev.map((m, i) =>
              i === idx
                ? { ...m, content: e.result, toolCalls: e.toolCalls, loading: false }
                : m,
            );
          });
        } else if (event === 'agent:hitl_required') {
          const e = payload as AgentHitlRequiredEvent;
          setHitlPending({ event: e, jobId: e.jobId });
        } else if (event === 'agent:failed') {
          const e = payload as AgentFailedEvent;
          setLoading(false);
          pendingJobRef.current = null;
          setMessages((prev) => {
            const idx = prev.findIndex((m) => m.loading);
            const errorMsg: AgentMessage = {
              id: crypto.randomUUID(),
              role: 'assistant',
              content: `Error: ${e.error}`,
            };
            if (idx === -1) return [...prev, errorMsg];
            return prev.map((m, i) => (i === idx ? { ...errorMsg, id: m.id } : m));
          });
        }
      },
      [],
    ),
  });

  void lastMessage;

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || loading) return;
      setLoading(true);

      const userMsg: AgentMessage = { id: crypto.randomUUID(), role: 'user', content: text };
      setMessages((prev) => [...prev, userMsg]);

      const loadingId = addLoadingMessage();

      try {
        const history = messages
          .filter((m) => !m.loading)
          .slice(-10)
          .map((m) => ({ role: m.role, content: m.content }));

        const res = await postAgent({ message: text, history });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const data = (await res.json()) as { cached?: boolean; result?: string; jobId?: string };

        if (data.cached && data.result) {
          resolveLoading(loadingId, data.result);
          setLoading(false);
          return;
        }

        if (data.jobId) {
          pendingJobRef.current = data.jobId;
          // Result arrives via WebSocket agent:done event
        } else {
          removeLoading(loadingId);
          setLoading(false);
        }
      } catch (err) {
        removeLoading(loadingId);
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: `Error: ${err instanceof Error ? err.message : String(err)}`,
          },
        ]);
        setLoading(false);
      }
    },
    [loading, messages, addLoadingMessage, resolveLoading, removeLoading],
  );

  const confirmHitl = useCallback(async () => {
    if (!hitlPending) return;
    const { jobId } = hitlPending;
    setHitlPending(null);
    const csrf = readCsrf();
    await fetch('/api/ai/agent/confirm', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'content-type': 'application/json',
        ...(csrf ? { 'x-csrf-token': csrf } : {}),
      },
      body: JSON.stringify({ jobId, confirmed: true }),
    });
  }, [hitlPending]);

  const cancelHitl = useCallback(() => {
    if (!hitlPending) return;
    setLoading(false);
    setHitlPending(null);
    setMessages((prev) => {
      const idx = prev.findIndex((m) => m.loading);
      if (idx === -1) return prev;
      return prev.map((m, i) =>
        i === idx ? { ...m, content: 'Action cancelled.', loading: false } : m,
      );
    });
  }, [hitlPending]);

  return { messages, loading, hitlPending, sendMessage, confirmHitl, cancelHitl };
}
