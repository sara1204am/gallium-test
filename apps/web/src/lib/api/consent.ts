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
    const c = readCookie('ga10_csrf');
    if (c) headers['x-csrf-token'] = c;
  }
  const res = await fetch(path, { ...init, credentials: 'include', headers });
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error');
  }
  return body as T;
}

export type ConsentAudience = 'staff' | 'subject';
export type SubjectType = 'user' | 'beneficiary';

export type ConsentTranslation = {
  id: string;
  lang: string;
  defaultLang: boolean;
  title: string;
  content: string;
  agreementId: string;
};

export type ConsentVersionRef = { id: string; versionId: string };

export type ConsentAgreement = {
  id: string;
  versionId: string;
  audience: ConsentAudience;
  isActive: boolean;
  expiresAt: string | null;
  parentId: string | null;
  parent: ConsentVersionRef | null;
  children: ConsentVersionRef[];
  createdAt: string;
  updatedAt: string;
  translations: ConsentTranslation[];
  _count: { acceptances: number };
  createdBy: { id: string; firstName: string | null; lastName: string | null };
};

// Acceptance rows are enriched server-side with the subject display name + language.
export type ConsentAcceptance = {
  id: string;
  subjectType: SubjectType;
  subjectId: string;
  name: string;
  lang: string;
  acceptedAt: string;
  ip: string | null;
};

export type ConsentPendingRow = {
  id: string;
  name: string;
  type: SubjectType;
  role?: string;
  email?: string;
  office?: string;
};

export type AcceptanceFilters = {
  subjectType?: SubjectType;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
};

export async function listConsentAgreements(
  audience?: ConsentAudience,
): Promise<ConsentAgreement[]> {
  const q = new URLSearchParams();
  if (audience) q.set('audience', audience);
  const qs = q.toString();
  return call(`/api/admin/consent${qs ? `?${qs}` : ''}`);
}

export async function getConsentAgreement(id: string): Promise<ConsentAgreement> {
  return call(`/api/admin/consent/${id}`);
}

export async function createConsentAgreement(data: {
  versionId: string;
  audience: ConsentAudience;
  expiresAt?: string | null;
}): Promise<ConsentAgreement> {
  return call(`/api/admin/consent`, { method: 'POST', body: JSON.stringify(data) }, true);
}

export async function setConsentActive(id: string, isActive: boolean): Promise<ConsentAgreement> {
  return call(
    `/api/admin/consent/${id}`,
    { method: 'PUT', body: JSON.stringify({ isActive }) },
    true,
  );
}

export async function bumpAgreement(id: string): Promise<ConsentAgreement> {
  return call(`/api/admin/consent/${id}/bump`, { method: 'POST' }, true);
}

export async function upsertTranslation(
  id: string,
  data: { lang: string; defaultLang: boolean; title: string; content: string },
): Promise<ConsentTranslation> {
  return call(
    `/api/admin/consent/${id}/translations`,
    { method: 'POST', body: JSON.stringify(data) },
    true,
  );
}

export async function setDefaultTranslation(
  id: string,
  translationId: string,
): Promise<ConsentAgreement> {
  return call(
    `/api/admin/consent/${id}/translations/${translationId}`,
    { method: 'PATCH' },
    true,
  );
}

export async function deleteTranslation(id: string, translationId: string): Promise<{ ok: true }> {
  return call(
    `/api/admin/consent/${id}/translations/${translationId}`,
    { method: 'DELETE' },
    true,
  );
}

export async function recordAcceptance(
  id: string,
  data: { subjectType: SubjectType; subjectId: string; translationId: string },
): Promise<{ id: string }> {
  return call(
    `/api/admin/consent/${id}/accept`,
    { method: 'POST', body: JSON.stringify(data) },
    true,
  );
}

function acceptanceQuery(params?: AcceptanceFilters & { cursor?: string; limit?: number }) {
  const q = new URLSearchParams();
  if (params?.subjectType) q.set('subjectType', params.subjectType);
  if (params?.dateFrom) q.set('dateFrom', params.dateFrom);
  if (params?.dateTo) q.set('dateTo', params.dateTo);
  if (params?.search) q.set('search', params.search);
  if (params?.cursor) q.set('cursor', params.cursor);
  if (params?.limit) q.set('limit', String(params.limit));
  return q.toString();
}

export async function listAcceptances(
  id: string,
  params?: AcceptanceFilters & { cursor?: string; limit?: number },
): Promise<{ rows: ConsentAcceptance[]; nextCursor: string | null }> {
  return call(`/api/admin/consent/${id}/acceptances?${acceptanceQuery(params)}`);
}

export async function exportAcceptancesCSV(id: string, params?: AcceptanceFilters): Promise<Blob> {
  const res = await fetch(`/api/admin/consent/${id}/acceptances/export?${acceptanceQuery(params)}`, {
    credentials: 'include',
  });
  if (!res.ok) throw new ApiError(res.status, 'http_error');
  return res.blob();
}

export async function listPending(id: string): Promise<ConsentPendingRow[]> {
  return call(`/api/admin/consent/${id}/pending`);
}

// Authenticated staff gate accept (idempotent).
export async function acceptStaffConsent(): Promise<{ ok: boolean }> {
  return call(`/api/user/consent/accept`, { method: 'POST' }, true);
}

// ─── AI ──────────────────────────────────────────────────────────────────────
export async function aiDraftAgreement(data: {
  prompt: string;
  lang: string;
}): Promise<{ title: string; content: string }> {
  return call(`/api/admin/consent/ai/draft`, { method: 'POST', body: JSON.stringify(data) }, true);
}

export async function aiImproveContent(data: {
  content: string;
  lang: string;
}): Promise<{ improved: string; changes: string[] }> {
  return call(
    `/api/admin/consent/ai/improve`,
    { method: 'POST', body: JSON.stringify(data) },
    true,
  );
}

export async function aiAuditContent(data: {
  content: string;
}): Promise<{ compliant: boolean; issues: string[]; suggestions: string[] }> {
  return call(`/api/admin/consent/ai/audit`, { method: 'POST', body: JSON.stringify(data) }, true);
}

export async function aiTranslateContent(data: {
  content: string;
  sourceLang: string;
  targetLang: string;
}): Promise<{ title: string; content: string }> {
  return call(
    `/api/admin/consent/ai/translate`,
    { method: 'POST', body: JSON.stringify(data) },
    true,
  );
}
