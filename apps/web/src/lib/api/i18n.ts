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

export interface TranslationRow {
  id: string;
  module: string;
  key: string;
  lang: string;
  value: string;
  updatedAt: number;
}

export interface TranslationList {
  items: TranslationRow[];
  total: number;
}

export async function listTranslations(opts: { module?: string; lang?: string; limit?: number; offset?: number } = {}): Promise<TranslationList> {
  const params = new URLSearchParams();
  if (opts.module) params.set('module', opts.module);
  if (opts.lang) params.set('lang', opts.lang);
  if (opts.limit !== undefined) params.set('limit', String(opts.limit));
  if (opts.offset !== undefined) params.set('offset', String(opts.offset));
  const qs = params.toString();
  return call(`/api/admin/i18n${qs ? `?${qs}` : ''}`, { method: 'GET' });
}

export async function upsertTranslation(input: { module: string; key: string; lang: string; value: string }): Promise<TranslationRow> {
  return call('/api/admin/i18n', { method: 'POST', body: JSON.stringify(input) }, { csrf: true });
}

export async function updateTranslation(id: string, value: string): Promise<TranslationRow> {
  return call(`/api/admin/i18n/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ value }) }, { csrf: true });
}

export async function deleteTranslation(id: string): Promise<{ id: string }> {
  return call(`/api/admin/i18n/${encodeURIComponent(id)}`, { method: 'DELETE' }, { csrf: true });
}

const TARGET_LOCALES = ['es', 'fr', 'pt', 'de', 'it', 'ar'] as const;

export async function aiTranslateKey(
  module: string,
  key: string,
  enText: string,
): Promise<Record<string, string>> {
  const result = await call<{ translations: Record<string, string> }>(
    '/api/ai/translate',
    { method: 'POST', body: JSON.stringify({ key, text: enText, targetLocales: [...TARGET_LOCALES] }) },
    { csrf: true },
  );
  return result.translations;
}
