import { repoGetMany, repoGetOne } from '@/lib/data/repo-helpers';
import { selectBackend } from '@/lib/data/selector';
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

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CatalogRow {
  id: string;
  code: string;
  name: string | null;
  nameTranslations: Record<string, string> | null;
  description: string | null;
  descriptionTranslations: Record<string, string> | null;
  officeId: string | null;
  parentCatalogId: string | null;
  sortOrder: number | null;
  icon: string | null;
  softDelete: boolean | null;
  createdAt: string | null;
  _count: { items: number };
  dependsOn: Array<{ parent: { id: string; code: string; name: string | null } }>;
}

export interface CatalogItemRow {
  id: string;
  catalogId: string;
  code: string;
  label: string | null;
  labelTranslations: Record<string, string> | null;
  parentItemId: string | null;
  sortOrder: number | null;
  active: boolean;
  softDelete: boolean | null;
  objectField: unknown;
  createdAt: string | null;
}

// ─── Catalog CRUD ─────────────────────────────────────────────────────────────

// DATA-006: catalog is a USEFUL read-only-cache entity. Reads route through
// `dataRepository` — online to `/api/catalogs`, offline to the `catalog`
// syncSnapshot. Writes keep their dedicated endpoints (registry: read-only).
export async function listCatalogs(): Promise<CatalogRow[]> {
  if (selectBackend() === 'offline') {
    return repoGetMany<CatalogRow>('catalog');
  }
  return call('/api/catalogs', { method: 'GET' });
}

export async function getCatalog(id: string): Promise<CatalogRow> {
  if (selectBackend() === 'offline') {
    const row = await repoGetOne<CatalogRow>('catalog', id);
    if (!row) throw new ApiError(404, 'not_found');
    return row;
  }
  return call(`/api/catalogs/${encodeURIComponent(id)}`, { method: 'GET' });
}

export interface CatalogCreateInput {
  code: string;
  name?: string;
  nameTranslations?: Record<string, string>;
  description?: string;
  descriptionTranslations?: Record<string, string>;
  officeId?: string;
  sourceLang?: string;
  parentCatalogId?: string | null;
  sortOrder?: number;
  icon?: string | null;
}

export async function createCatalog(input: CatalogCreateInput): Promise<CatalogRow> {
  return call('/api/catalogs', { method: 'POST', body: JSON.stringify(input) }, { csrf: true });
}

export interface CatalogUpdateInput {
  name?: string;
  nameTranslations?: Record<string, string>;
  description?: string;
  descriptionTranslations?: Record<string, string>;
  officeId?: string | null;
  sourceLang?: string;
  parentCatalogId?: string | null;
  sortOrder?: number;
  icon?: string | null;
}

export async function updateCatalog(id: string, input: CatalogUpdateInput): Promise<CatalogRow> {
  return call(`/api/catalogs/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(input) }, { csrf: true });
}

export async function deleteCatalog(id: string): Promise<{ ok: boolean }> {
  return call(`/api/catalogs/${encodeURIComponent(id)}`, { method: 'DELETE' }, { csrf: true });
}

export async function cloneCatalog(catalogId: string, newCode: string, newName?: string): Promise<CatalogRow> {
  return call('/api/catalogs/clone', { method: 'POST', body: JSON.stringify({ catalogId, newCode, newName }) }, { csrf: true });
}

// ─── Dependency management ────────────────────────────────────────────────────

export async function addDependency(catalogId: string, parentId: string): Promise<{ ok: boolean }> {
  return call(`/api/catalogs/${encodeURIComponent(catalogId)}/deps`, { method: 'POST', body: JSON.stringify({ parentId }) }, { csrf: true });
}

export async function removeDependency(catalogId: string, parentId: string): Promise<{ ok: boolean }> {
  return call(`/api/catalogs/${encodeURIComponent(catalogId)}/deps?parentId=${encodeURIComponent(parentId)}`, { method: 'DELETE' }, { csrf: true });
}

// ─── Item CRUD ────────────────────────────────────────────────────────────────

export async function listItems(
  catalogId: string,
  opts: { parentItemId?: string; activeOnly?: boolean } = {},
): Promise<CatalogItemRow[]> {
  const params = new URLSearchParams();
  if (opts.parentItemId) params.set('parentItemId', opts.parentItemId);
  if (opts.activeOnly !== undefined) params.set('activeOnly', String(opts.activeOnly));
  const qs = params.toString();
  return call(`/api/catalogs/${encodeURIComponent(catalogId)}/items${qs ? `?${qs}` : ''}`, { method: 'GET' });
}

export interface ItemCreateInput {
  code: string;
  label?: string;
  labelTranslations?: Record<string, string>;
  parentItemId?: string;
  sortOrder?: number;
  objectField?: Record<string, unknown>;
  sourceLang?: string;
}

export async function createItem(catalogId: string, input: ItemCreateInput): Promise<CatalogItemRow> {
  return call(`/api/catalogs/${encodeURIComponent(catalogId)}/items`, { method: 'POST', body: JSON.stringify(input) }, { csrf: true });
}

export interface ItemUpdateInput {
  code?: string;
  label?: string;
  labelTranslations?: Record<string, string>;
  parentItemId?: string | null;
  sortOrder?: number;
  active?: boolean;
  objectField?: Record<string, unknown>;
  sourceLang?: string;
}

export async function updateItem(catalogId: string, itemId: string, input: ItemUpdateInput): Promise<CatalogItemRow> {
  return call(`/api/catalogs/${encodeURIComponent(catalogId)}/items/${encodeURIComponent(itemId)}`, { method: 'PUT', body: JSON.stringify(input) }, { csrf: true });
}

export async function deleteItem(catalogId: string, itemId: string): Promise<{ ok: boolean }> {
  return call(`/api/catalogs/${encodeURIComponent(catalogId)}/items/${encodeURIComponent(itemId)}`, { method: 'DELETE' }, { csrf: true });
}

// ─── Tree reorder ──────────────────────────────────────────────────────────────

export interface CatalogTreeNode {
  id: string;
  parentCatalogId: string | null;
  sortOrder: number;
}

export async function reorderCatalogTree(nodes: CatalogTreeNode[]): Promise<{ updated: number }> {
  return call('/api/catalogs/reorder-tree', { method: 'PATCH', body: JSON.stringify({ nodes }) }, { csrf: true });
}

// ─── Item reorder (existing endpoint) ───────────────────────────────────────────

export async function reorderItems(
  catalogId: string,
  items: Array<{ id: string; sortOrder: number }>,
): Promise<{ updated: number }> {
  return call('/api/catalogs/reorder', { method: 'PATCH', body: JSON.stringify({ catalogId, items }) }, { csrf: true });
}

// ─── Cross-catalog overlap ──────────────────────────────────────────────────────

export interface CatalogOverlap {
  catalogId: string;
  code: string;
  name: string | null;
  count: number;
  sharedCodes: string[];
}

export async function getCatalogOverlap(catalogId: string): Promise<CatalogOverlap[]> {
  return call(`/api/catalogs/${encodeURIComponent(catalogId)}/overlap`, { method: 'GET' });
}

// ─── AI: suggest items / sort items / translate label ────────────────────────────

export interface AiSuggestedItem {
  code: string;
  labels: Record<string, string>;
}

export async function aiSuggestItems(input: {
  catalogId: string;
  parentItemId?: string;
  count: number;
  targetLocales: string[];
}): Promise<AiSuggestedItem[]> {
  const res = await call<{ items: AiSuggestedItem[] }>(
    '/api/ai/catalog-suggest-items',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
  return res.items;
}

export async function aiSortItems(input: { catalogId: string; hint?: string }): Promise<string[]> {
  const res = await call<{ orderedIds: string[] }>(
    '/api/ai/catalog-sort-items',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
  return res.orderedIds;
}

export async function aiTranslateLabel(input: {
  catalogId?: string;
  text: string;
  sourceLang: string;
  targetLocales: string[];
  context?: string;
}): Promise<Record<string, string>> {
  const res = await call<{ translations: Record<string, string> }>(
    '/api/ai/catalog-translate',
    { method: 'POST', body: JSON.stringify({ ...input, field: 'label' }) },
    { csrf: true },
  );
  return res.translations;
}
