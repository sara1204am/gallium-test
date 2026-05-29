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

export interface OfficeRow {
  id: string;
  name: string | null;
  code: string;
  typeId: string | null;
  icon: string | null;
  countryCt: string | null;
  address: string | null;
  regionCt: string | null;
  cityCt: string | null;
  gpsCoordinates: string | null;
  hours: string | null;
  phone: string | null;
  notes: string | null;
  officeDependencyId: string | null;
  softDelete: boolean | null;
  status: boolean | null;
  objectField: unknown;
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
  typeId?: string;
  icon?: string;
  countryCt?: string;
  address?: string;
  regionCt?: string;
  cityCt?: string;
  gpsCoordinates?: string;
  hours?: string;
  phone?: string;
  notes?: string;
}

export async function createOffice(input: OfficeCreateInput): Promise<OfficeRow> {
  return call('/api/admin/offices', { method: 'POST', body: JSON.stringify(input) }, { csrf: true });
}

export interface OfficeUpdateInput {
  name?: string;
  code?: string;
  typeId?: string;
  icon?: string;
  countryCt?: string;
  address?: string;
  regionCt?: string;
  cityCt?: string;
  gpsCoordinates?: string;
  hours?: string;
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
