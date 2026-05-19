// Client wrappers for /api/forms/*. Uses CSRF header on mutations.
import type { FormField } from '@ga10/shared';
import { ApiError } from './auth';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function call<T>(path: string, init: RequestInit = {}, opts: { csrf?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (opts.csrf) {
    const c = readCookie('zn45_csrf');
    if (c) headers['x-csrf-token'] = c;
  }
  const res = await fetch(path, { ...init, credentials: 'include', headers });
  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try { body = JSON.parse(text); } catch { body = text; }
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string; details?: unknown } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error', err?.details);
  }
  return body as T;
}

export interface FormSummary {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  version: number;
  status: string;
}

export interface FormDetail extends FormSummary {
  fields: FormField[];
}

export interface SubmitResult {
  id: string;
  submittedAt: string;
}

export interface ResponseRow {
  id: string;
  userEmail: string | null;
  userName: string | null;
  submittedAt: string;
  values: Record<string, unknown>;
}

export async function listForms(): Promise<{ items: FormSummary[] }> {
  return call('/api/forms', { method: 'GET' });
}

export async function getForm(id: string): Promise<FormDetail> {
  return call(`/api/forms/${encodeURIComponent(id)}`, { method: 'GET' });
}

export async function submitResponse(id: string, values: Record<string, unknown>): Promise<SubmitResult> {
  return call(
    `/api/forms/${encodeURIComponent(id)}/responses`,
    { method: 'POST', body: JSON.stringify({ values }) },
    { csrf: true },
  );
}

export async function listResponses(id: string, opts: { limit?: number; offset?: number } = {}): Promise<{ items: ResponseRow[]; total: number }> {
  const params = new URLSearchParams();
  if (opts.limit !== undefined) params.set('limit', String(opts.limit));
  if (opts.offset !== undefined) params.set('offset', String(opts.offset));
  const qs = params.toString();
  return call(`/api/forms/${encodeURIComponent(id)}/responses${qs ? `?${qs}` : ''}`, { method: 'GET' });
}
