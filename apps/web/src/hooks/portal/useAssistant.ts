'use client';
// useAssistant — manages the AI assistant conversation state.
// Sends messages to POST /api/portal/assistant/chat and records
// 👍/👎 feedback via POST /api/portal/assistant/feedback.
import { useState, useCallback } from 'react';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';

export interface AssistantMessage {
  role: 'user' | 'assistant';
  content: string;
  /** Present only on assistant messages — for feedback submission. */
  logId?: string;
}

interface ChatResponse {
  reply: string;
  logId: string;
}

export function useAssistant() {
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isRateLimited, setIsRateLimited] = useState(false);

  const sendMessage = useCallback(async (text: string): Promise<void> => {
    if (!text.trim() || isLoading) return;

    setError(null);
    setIsRateLimited(false);

    // Optimistically add the user message.
    const userMessage: AssistantMessage = { role: 'user', content: text.trim() };
    setMessages((prev) => [...prev, userMessage]);
    setIsLoading(true);

    // Build history from current messages (last 10 exchanges = 20 messages).
    const currentMessages = [...messages, userMessage];
    const history = currentMessages.slice(-20).map((m) => ({
      role: m.role,
      content: m.content,
    }));
    // The last item in history IS the user message, exclude it from history
    // (the server receives it as the `message` field).
    const historyWithoutLast = history.slice(0, -1);

    try {
      const result = await portalApi.post<ChatResponse>('/api/portal/assistant/chat', {
        message: text.trim(),
        history: historyWithoutLast,
      });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: result.reply, logId: result.logId },
      ]);
    } catch (e) {
      if (e instanceof PortalApiError && e.status === 429) {
        setIsRateLimited(true);
        // Remove the optimistically added user message on rate-limit.
        setMessages((prev) => prev.slice(0, -1));
      } else {
        setError('error');
        // Remove the optimistically added user message on error.
        setMessages((prev) => prev.slice(0, -1));
      }
    } finally {
      setIsLoading(false);
    }
  }, [messages, isLoading]);

  const submitFeedback = useCallback(async (logId: string, thumbsUp: boolean): Promise<void> => {
    try {
      await portalApi.post('/api/portal/assistant/feedback', {
        logId,
        feedback: thumbsUp ? 'up' : 'down',
      });
    } catch {
      // Feedback failure is silent — non-blocking UX.
    }
  }, []);

  const clearMessages = useCallback(() => {
    setMessages([]);
    setError(null);
    setIsRateLimited(false);
  }, []);

  return {
    messages,
    isLoading,
    error,
    isRateLimited,
    sendMessage,
    submitFeedback,
    clearMessages,
  };
}
