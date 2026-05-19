import { ApiError } from './auth';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  const c = readCookie('zn45_csrf');
  if (c) headers['x-csrf-token'] = c;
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

export async function aiCatalogTranslate(params: {
  text: string;
  sourceLang: string;
  targetLocales: string[];
  field: 'name' | 'description' | 'label';
  context?: string;
}): Promise<Record<string, string>> {
  const result = await call<{ translations: Record<string, string> }>(
    '/api/ai/catalog-translate',
    { method: 'POST', body: JSON.stringify(params) },
  );
  return result.translations;
}

export async function aiCatalogSuggest(params: {
  field: 'name' | 'description' | 'label';
  lang: string;
  currentText?: string;
  context?: string;
  count?: number;
}): Promise<string[]> {
  const result = await call<{ suggestions: string[] }>(
    '/api/ai/catalog-suggest',
    { method: 'POST', body: JSON.stringify({ ...params, count: params.count ?? 3 }) },
  );
  return result.suggestions;
}
