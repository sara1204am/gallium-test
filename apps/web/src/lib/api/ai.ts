// Client wrapper for /api/ai/suggest. Auto-suggest sends the current
// field metadata + the rest of the form values for context; the server
// strips PII keys before forwarding to the LLM.
import { ApiError } from './auth';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export interface SuggestInput {
  fieldKey: string;
  fieldLabel?: string;
  fieldType: string;
  currentValue?: string;
  context?: Record<string, unknown>;
  recentValues?: string[];
  language?: string;
}

export interface Suggestion {
  value: string;
  confidence: number;
}

export interface SuggestResult {
  suggestions: Suggestion[];
}

export async function suggest(input: SuggestInput): Promise<SuggestResult> {
  const csrf = readCookie('zn45_csrf');
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (csrf) headers['x-csrf-token'] = csrf;

  const res = await fetch('/api/ai/suggest', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(input),
  });
  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try { body = JSON.parse(text); } catch { body = text; }
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string; details?: unknown } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error', err?.details);
  }
  return body as SuggestResult;
}
