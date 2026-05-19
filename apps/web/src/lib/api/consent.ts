import { ApiError } from './auth';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function call<T>(path: string, init: RequestInit = {}, csrf = false): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (csrf) {
    const c = readCookie('zn45_csrf');
    if (c) headers['x-csrf-token'] = c;
  }
  const res = await fetch(path, { ...init, credentials: 'include', headers });
  const text = await res.text();
  let body: unknown = null;
  if (text) { try { body = JSON.parse(text); } catch { body = text; } }
  if (!res.ok) {
    const err = (body as { error?: { code?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error');
  }
  return body as T;
}

export type ConsentTranslation = { id: string; lang: string; defaultLang: boolean; title: string; content: string; agreementId: string };
export type ConsentAgreement = {
  id: string;
  versionId: string;
  isActive: boolean;
  createdAt: string;
  userId: string;
  translations: ConsentTranslation[];
  _count: { acceptances: number };
  createdBy: { id: string; firstName: string | null; lastName: string | null };
};
export type ConsentAcceptance = {
  id: string; subjectId: string; model: string;
  agreementId: string; translationId: string; acceptedAt: string; ip: string | null;
};

export async function listConsentAgreements(): Promise<ConsentAgreement[]> {
  return call(`/api/admin/consent`);
}

export async function getConsentAgreement(id: string): Promise<ConsentAgreement> {
  return call(`/api/admin/consent/${id}`);
}

export async function createConsentAgreement(data: { versionId: string }): Promise<ConsentAgreement> {
  return call(`/api/admin/consent`, { method: 'POST', body: JSON.stringify(data) }, true);
}

export async function setConsentActive(id: string, isActive: boolean): Promise<ConsentAgreement> {
  return call(`/api/admin/consent/${id}`, { method: 'PUT', body: JSON.stringify({ isActive }) }, true);
}

export async function upsertTranslation(id: string, data: {
  lang: string; defaultLang: boolean; title: string; content: string;
}): Promise<ConsentTranslation> {
  return call(`/api/admin/consent/${id}/translations`, { method: 'POST', body: JSON.stringify(data) }, true);
}

export async function recordAcceptance(id: string, data: {
  subjectId: string; model: string; translationId: string;
}): Promise<ConsentAcceptance> {
  return call(`/api/admin/consent/${id}/accept`, { method: 'POST', body: JSON.stringify(data) }, true);
}

export async function listAcceptances(id: string, params?: { cursor?: string; limit?: number }): Promise<{ rows: ConsentAcceptance[]; nextCursor: string | null }> {
  const q = new URLSearchParams();
  if (params?.cursor) q.set('cursor', params.cursor);
  if (params?.limit) q.set('limit', String(params.limit));
  return call(`/api/admin/consent/${id}/acceptances?${q}`);
}
