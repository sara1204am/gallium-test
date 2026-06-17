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

export type OfficeType =
  | 'HQ' | 'REGIONAL_OFFICE' | 'HOSPITAL' | 'CLINIC' | 'PHARMACY'
  | 'LABORATORY' | 'ADMINISTRATIVE' | 'WAREHOUSE' | 'FIELD_OFFICE' | 'OTHER';

export interface OperatingHours {
  days: string;
  openTime: string;
  closeTime: string;
}

export interface OfficeRow {
  id: string;
  name: string | null;
  code: string;
  typeId: OfficeType | null;
  icon: string | null;
  countryCt: string | null;
  address: string | null;
  addressStreet: string | null;
  addressPostalCode: string | null;
  addressCity: string | null;
  addressCountry: string | null;
  regionCt: string | null;
  cityCt: string | null;
  gpsCoordinates: string | null;
  hours: OperatingHours[] | null;
  phone: string | null;
  notes: string | null;
  officeDependencyId: string | null;
  softDelete: boolean;
  status: boolean;
  createdAt: string | null;
}

export interface OfficeNode extends OfficeRow {
  children: OfficeNode[];
}

export async function getOfficeTree(): Promise<OfficeNode[]> {
  return call('/api/admin/offices?tree=1', { method: 'GET' });
}

export async function listOffices(opts: { cursor?: string; limit?: number; search?: string } = {}): Promise<{
  rows: OfficeRow[];
  nextCursor?: string;
  total: number;
}> {
  const params = new URLSearchParams();
  if (opts.cursor) params.set('cursor', opts.cursor);
  if (opts.limit !== undefined) params.set('limit', String(opts.limit));
  if (opts.search) params.set('search', opts.search);
  const qs = params.toString();
  return call(`/api/admin/offices${qs ? `?${qs}` : ''}`, { method: 'GET' });
}

export async function getOffice(id: string): Promise<OfficeRow> {
  return call(`/api/admin/offices/${encodeURIComponent(id)}`, { method: 'GET' });
}

export interface OfficeCreateInput {
  code: string;
  name?: string;
  parentId?: string;
  typeId?: OfficeType;
  icon?: string;
  countryCt?: string;
  address?: string;
  addressStreet?: string;
  addressPostalCode?: string;
  addressCity?: string;
  addressCountry?: string;
  regionCt?: string;
  cityCt?: string;
  gpsCoordinates?: string;
  hours?: OperatingHours[];
  phone?: string;
  notes?: string;
}

export async function createOffice(input: OfficeCreateInput): Promise<OfficeRow> {
  return call('/api/admin/offices', { method: 'POST', body: JSON.stringify(input) }, { csrf: true });
}

export interface OfficeUpdateInput {
  name?: string;
  code?: string;
  typeId?: OfficeType;
  icon?: string;
  countryCt?: string;
  address?: string;
  addressStreet?: string;
  addressPostalCode?: string;
  addressCity?: string;
  addressCountry?: string;
  regionCt?: string;
  cityCt?: string;
  gpsCoordinates?: string;
  hours?: OperatingHours[];
  phone?: string;
  notes?: string;
  status?: boolean;
}

export async function updateOffice(id: string, input: OfficeUpdateInput): Promise<OfficeRow> {
  return call(`/api/admin/offices/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(input) }, { csrf: true });
}

export async function moveOffice(id: string, parentId: string | null): Promise<OfficeRow> {
  return call(`/api/admin/offices/${encodeURIComponent(id)}/move`, { method: 'PUT', body: JSON.stringify({ parentId }) }, { csrf: true });
}

export async function deleteOffice(id: string): Promise<{ ok: boolean }> {
  return call(`/api/admin/offices/${encodeURIComponent(id)}`, { method: 'DELETE' }, { csrf: true });
}

export async function getTrash(): Promise<OfficeRow[]> {
  return call('/api/admin/offices/trash', { method: 'GET' });
}

export async function restoreOffice(id: string): Promise<OfficeRow> {
  return call(`/api/admin/offices/${encodeURIComponent(id)}/restore`, { method: 'POST' }, { csrf: true });
}

export interface OfficeStats {
  beneficiaryCount: number;
  documentCount: number;
  contactCount: number;
  userCount: number;
  childCount: number;
}

export async function getOfficeStats(id: string): Promise<OfficeStats> {
  return call(`/api/admin/offices/${encodeURIComponent(id)}/stats`, { method: 'GET' });
}

// ─── Office relations (related records by officeId) ─────────────────────────────

export type OfficeRelationEntity = 'users' | 'contacts' | 'documents' | 'beneficiaries';

export interface OfficeRelationRow {
  id: string;
  primary: string;
  secondary: string | null;
  tertiary: string | null;
}

export interface OfficeRelationsResult {
  rows: OfficeRelationRow[];
  nextCursor: string | null;
}

export async function getOfficeRelations(
  id: string,
  entity: OfficeRelationEntity,
  opts: { cursor?: string; limit?: number } = {},
): Promise<OfficeRelationsResult> {
  const params = new URLSearchParams({ entity });
  if (opts.cursor) params.set('cursor', opts.cursor);
  if (opts.limit !== undefined) params.set('limit', String(opts.limit));
  return call(`/api/admin/offices/${encodeURIComponent(id)}/relations?${params.toString()}`, { method: 'GET' });
}

// ─── AI: Fill GPS + Standardize Address ────────────────────────────────────────

export async function fillOfficeGps(input: {
  address?: string;
  cityCt?: string;
  countryCt?: string;
  regionCt?: string;
}): Promise<{ gpsCoordinates: string }> {
  return call('/api/ai/office-gps', { method: 'POST', body: JSON.stringify(input) }, { csrf: true });
}

export async function standardizeOfficeAddress(input: {
  address: string;
}): Promise<{
  addressStreet?: string;
  addressPostalCode?: string;
  addressCity?: string;
  addressCountry?: string;
}> {
  return call(
    '/api/ai/office-standardize-address',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}
