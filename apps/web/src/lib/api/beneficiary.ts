import { type DataRecord, dataRepository } from '@/lib/data';
import { repoGetMany, repoGetOne } from '@/lib/data/repo-helpers';
import { selectBackend } from '@/lib/data/selector';
import { createListFetcher } from './create-list-fetcher';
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
    const c = readCookie('ga10_csrf');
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

export interface BeneficiaryRow {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  username: string | null;
  genderCt: string | null;
  gradeLevel: string | null;
  cityCt: string | null;
  teacherCt: string | null;
  birthDate: string | null;
  photo: string | null;
  objectField: unknown;
  status: string | null;
  officeId: string | null;
  maritalStatusCt: string | null;
  educationLevelCt: string | null;
  addressCountryCt: string | null;
  tags: string[];
  profilePhotoDmsId: string | null;
  caseCode?: string | null;
  caseStatus?: string | null;
  caseType?: string | null;
  assignedWorkerId?: string | null;
  referralDate?: string | null;
  riskLevelCt?: string | null;
  createdAt: string | null;
  softDelete: boolean | null;
  office: { id: string; name: string | null; code: string } | null;
}

export interface BeneficiaryListResult {
  rows: BeneficiaryRow[];
  nextCursor?: string;
  total: number;
}

export interface BeneficiaryListOpts {
  cursor?: string;
  limit?: number;
  sort?: string;
  search?: string;
  status?: string;
  officeId?: string;
  genderCt?: string;
  /** Advanced FilterBuilder groups, base64(JSON) — translated server-side. */
  filter?: string;
}

/**
 * List beneficiaries via the shared list-fetcher (online → `/api/beneficiaries`;
 * offline → Dexie snapshot via the repository). Advanced filter groups (`filter`)
 * are online-only. No component touches `fetch` directly (ADR-007 / data-layer rule).
 */
export const listBeneficiaries = createListFetcher<BeneficiaryRow, BeneficiaryListOpts>({
  endpoint: '/api/beneficiaries',
  listKey: 'rows',
  offline: async (opts) => {
    const rows = await repoGetMany<BeneficiaryRow>('beneficiary', {
      where: {
        ...(opts.status ? { status: opts.status } : {}),
        ...(opts.officeId ? { officeId: opts.officeId } : {}),
        ...(opts.genderCt ? { genderCt: opts.genderCt } : {}),
      },
      search: opts.search,
      sort: opts.sort,
      limit: opts.limit,
    });
    return { rows, nextCursor: undefined, total: rows.length };
  },
});

export async function getBeneficiary(id: string, opts: { includeDeleted?: boolean } = {}): Promise<BeneficiaryRow> {
  if (selectBackend() === 'offline') {
    const row = await repoGetOne<BeneficiaryRow>('beneficiary', id);
    if (!row) throw new ApiError(404, 'not_found');
    return row;
  }
  const qs = opts.includeDeleted ? '?includeDeleted=1' : '';
  return call(`/api/beneficiaries/${encodeURIComponent(id)}${qs}`, { method: 'GET' });
}

export interface BeneficiaryCreateInput {
  firstName: string;
  lastName: string;
  email: string;
  username: string;
  password: string;
  genderCt?: string;
  gradeLevel?: string;
  cityCt?: string;
  teacherCt?: string;
  birthDate?: string;
  photo?: string;
  officeId?: string;
  maritalStatusCt?: string;
  educationLevelCt?: string;
  addressCountryCt?: string;
  tags?: string[];
  profilePhotoDmsId?: string | null;
  caseType?: string;
  assignedWorkerId?: string | null;
  referralDate?: string;
  riskLevelCt?: string;
}

export async function createBeneficiary(input: BeneficiaryCreateInput): Promise<BeneficiaryRow> {
  // Offline: stage a `create` op in the sync outbox via the repository (which
  // queues through the SharedWorker engine and writes an optimistic snapshot).
  // The engine flushes on reconnect. No `id` → the offline backend mints one.
  if (selectBackend() === 'offline') {
    const row = await dataRepository.upsert('beneficiary', { ...input } as unknown as DataRecord);
    return row as unknown as BeneficiaryRow;
  }
  return call('/api/beneficiaries', { method: 'POST', body: JSON.stringify(input) }, { csrf: true });
}

export interface BeneficiaryUpdateInput {
  firstName?: string;
  lastName?: string;
  email?: string;
  username?: string;
  password?: string;
  status?: 'active' | 'inactive';
  genderCt?: string;
  gradeLevel?: string;
  cityCt?: string;
  teacherCt?: string;
  birthDate?: string;
  photo?: string;
  officeId?: string;
  maritalStatusCt?: string;
  educationLevelCt?: string;
  addressCountryCt?: string;
  tags?: string[];
  profilePhotoDmsId?: string | null;
  caseType?: string;
  assignedWorkerId?: string | null;
  referralDate?: string;
  riskLevelCt?: string;
}

export async function updateBeneficiary(id: string, input: BeneficiaryUpdateInput): Promise<BeneficiaryRow> {
  // Offline: stage an `update` op (id present → the backend records kind=update).
  if (selectBackend() === 'offline') {
    const row = await dataRepository.upsert('beneficiary', { id, ...input } as unknown as DataRecord);
    return row as unknown as BeneficiaryRow;
  }
  return call(`/api/beneficiaries/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(input) }, { csrf: true });
}

export async function deleteBeneficiary(id: string): Promise<{ ok: boolean }> {
  // Offline: stage a `delete` op (soft-delete reconciles on reconnect).
  if (selectBackend() === 'offline') {
    await dataRepository.remove('beneficiary', id);
    return { ok: true };
  }
  return call(`/api/beneficiaries/${encodeURIComponent(id)}`, { method: 'DELETE' }, { csrf: true });
}

export async function restoreBeneficiary(id: string): Promise<{ ok: boolean }> {
  return call(`/api/beneficiaries/${encodeURIComponent(id)}/restore`, { method: 'POST', body: '{}' }, { csrf: true });
}

export interface BeneficiarySearchHit {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  officeId: string | null;
}

/** Typeahead search over beneficiary name/email. Uses /api/beneficiaries/search. */
export async function searchBeneficiaries(q: string, limit = 20): Promise<BeneficiarySearchHit[]> {
  const qs = new URLSearchParams({ q, limit: String(limit) });
  const { rows } = await call<{ rows: BeneficiarySearchHit[] }>(`/api/beneficiaries/search?${qs}`, { method: 'GET' });
  return rows;
}
