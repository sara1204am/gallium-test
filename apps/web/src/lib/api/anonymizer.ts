import type {
  AnonymizerEntityType,
  AnonymizerFieldRule,
  AnonymizerPreset,
  AnonymizerSystemPreset,
} from '@ga10/shared/types/anonymizer';
import { readCsrf } from '@/lib/csrf';

export interface AnonymizerLog {
  id: string;
  entityType: string;
  entityId: string;
  requestedBy: string;
  fieldsRedacted: string[];
  status: string;
  error: string | null;
  jobId: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface AnonymizerStats {
  total: number;
  last30: number;
  topFields: { name: string; count: number }[];
  successRate: number;
}

export interface EntitySearchResult {
  id: string;
  name: string;
  sub: string;
  office: string;
  initials: string;
}

export interface AnonymizerFieldPreview {
  name: string;
  value: string;
  pii: boolean;
  aiPii: boolean;
}

export interface BulkCandidate {
  id: string;
  name: string;
  email: string;
  office: string;
  status: string;
  pending: boolean;
}

export interface BulkResult {
  created: { entityId: string; logId: string; jobId: string }[];
  skipped: string[];
}

const BASE = '/api/admin/anonymizer';

export class AnonymizerApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
  ) {
    super(code);
  }
}

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new AnonymizerApiError(res.status, await codeOf(res));
  return res.json() as Promise<T>;
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrf() },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new AnonymizerApiError(res.status, await codeOf(res));
  return res.json() as Promise<T>;
}

async function patch<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrf() },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new AnonymizerApiError(res.status, await codeOf(res));
  return res.json() as Promise<T>;
}

async function del<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    method: 'DELETE',
    headers: { 'X-CSRF-Token': readCsrf() },
  });
  if (!res.ok) throw new AnonymizerApiError(res.status, await codeOf(res));
  return res.json() as Promise<T>;
}

async function codeOf(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { code?: string } };
    return body?.error?.code ?? `http_${res.status}`;
  } catch {
    return `http_${res.status}`;
  }
}

export function getAnonymizerLogs(params: { status?: 'all' | 'FAILED'; cursor?: string; limit?: number } = {}) {
  const sp = new URLSearchParams();
  if (params.status) sp.set('status', params.status);
  if (params.cursor) sp.set('cursor', params.cursor);
  if (params.limit) sp.set('limit', String(params.limit));
  const qs = sp.toString();
  return get<{ items: AnonymizerLog[]; nextCursor: string | null }>(`${BASE}${qs ? `?${qs}` : ''}`);
}

export function getAnonymizerStats() {
  return get<AnonymizerStats>(`${BASE}/stats`);
}

export function searchEntities(entityType: AnonymizerEntityType, q: string) {
  const sp = new URLSearchParams({ entityType, q });
  return get<{ items: EntitySearchResult[] }>(`${BASE}/search?${sp.toString()}`);
}

export function getEntityFields(entityType: AnonymizerEntityType, entityId: string) {
  const sp = new URLSearchParams({ entityType, entityId });
  return get<{ fields: AnonymizerFieldPreview[] }>(`${BASE}/fields?${sp.toString()}`);
}

export function detectAiFields(entityType: AnonymizerEntityType, fieldNames: string[]) {
  return post<{ aiFields: string[] }>(`${BASE}/detect`, { entityType, fieldNames });
}

export function enqueueAnonymizerJob(input: {
  entityType: AnonymizerEntityType;
  entityId: string;
  fieldRules: AnonymizerFieldRule[];
}) {
  return post<{ logId: string; jobId: string }>(BASE, input);
}

export function getBulkCandidates() {
  return get<{ items: BulkCandidate[] }>(`${BASE}/bulk`);
}

export function enqueueAnonymizerBulk(input: {
  entityType: AnonymizerEntityType;
  entityIds: string[];
  fieldRules: AnonymizerFieldRule[];
}) {
  return post<BulkResult>(`${BASE}/bulk`, input);
}

const PRESETS_BASE = `${BASE}/presets`;

export function listAnonymizerPresets() {
  return get<{ system: AnonymizerSystemPreset[]; custom: AnonymizerPreset[] }>(PRESETS_BASE);
}

export function previewAnonymizerPresetRule(rule: string) {
  return get<{ rule: string; value: string }>(`${PRESETS_BASE}?preview=1&rule=${encodeURIComponent(rule)}`);
}

export function createAnonymizerPreset(input: { name: string; description?: string; rule: string; icon?: string }) {
  return post<AnonymizerPreset>(PRESETS_BASE, input);
}

export function getAnonymizerPreset(id: string) {
  return get<AnonymizerPreset>(`${PRESETS_BASE}/${id}`);
}

export function updateAnonymizerPreset(id: string, body: { name?: string; description?: string | null; rule?: string; icon?: string | null }) {
  return patch<AnonymizerPreset>(`${PRESETS_BASE}/${id}`, body);
}

export function deleteAnonymizerPreset(id: string) {
  return del<{ ok: true }>(`${PRESETS_BASE}/${id}`);
}
