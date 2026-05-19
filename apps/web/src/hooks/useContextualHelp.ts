'use client';

import { useCallback, useState } from 'react';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export interface ContextualHelpResult {
  answer: string;
  relatedActions?: string[];
}

interface UseContextualHelpReturn {
  loading: boolean;
  error: string | null;
  ask: (module: string, question: string, language?: string) => Promise<ContextualHelpResult | null>;
}

export function useContextualHelp(): UseContextualHelpReturn {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = useCallback(async (
    module: string,
    question: string,
    language?: string,
  ): Promise<ContextualHelpResult | null> => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/contextual-help', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(readCookie('zn45_csrf') ? { 'x-csrf-token': readCookie('zn45_csrf')! } : {}),
        },
        body: JSON.stringify({ module, question, ...(language ? { language } : {}) }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: { code?: string } };
        const code = body?.error?.code ?? 'internal';
        setError(code);
        return null;
      }

      const data = await res.json() as ContextualHelpResult;
      return data;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'network_error';
      setError(msg);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, error, ask };
}
