import type {
  AnonymizerEntityType,
  AnonymizerFieldRule,
  AnonymizerPreset,
  AnonymizerSystemPreset,
} from '@ga10/shared/types/anonymizer';
import { call, getCsrfToken, ApiError } from './client';

export { ApiError as AnonymizerApiError };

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

function csrf(): Record<string, string> {
  const token = getCsrfToken();
  return token ? { 'X-CSRF-Token': token } : {};
}

export function getAnonymizerLogs(params: { status?: 'all' | 'FAILED'; cursor?: string; limit?: number } = {}) {
  const sp = new URLSearchParams();
  if (params.status) sp.set('status', params.status);
  if (params.cursor) sp.set('cursor', params.cursor);
  if (params.limit) sp.set('limit', String(params.limit));
  const qs = sp.toString();
  return call<{ items: AnonymizerLog[]; nextCursor: string | null }>(`${BASE}${qs ? `?${qs}` : ''}`);
}

export function getAnonymizerStats() {
  return call<AnonymizerStats>(`${BASE}/stats`);
}

export function searchEntities(entityType: AnonymizerEntityType, q: string) {
  const sp = new URLSearchParams({ entityType, q });
  return call<{ items: EntitySearchResult[] }>(`${BASE}/search?${sp.toString()}`);
}

export function getEntityFields(entityType: AnonymizerEntityType, entityId: string) {
  const sp = new URLSearchParams({ entityType, entityId });
  return call<{ fields: AnonymizerFieldPreview[] }>(`${BASE}/fields?${sp.toString()}`);
}

export function detectAiFields(entityType: AnonymizerEntityType, fieldNames: string[]) {
  return call<{ aiFields: string[] }>(`${BASE}/detect`, {
    method: 'POST',
    headers: csrf(),
    body: JSON.stringify({ entityType, fieldNames }),
  });
}

export function enqueueAnonymizerJob(input: {
  entityType: AnonymizerEntityType;
  entityId: string;
  fieldRules: AnonymizerFieldRule[];
}) {
  return call<{ logId: string; jobId: string }>(BASE, {
    method: 'POST',
    headers: csrf(),
    body: JSON.stringify(input),
  });
}

export function getBulkCandidates(entityType: AnonymizerEntityType) {
  const sp = new URLSearchParams({ entityType });
  return call<{ items: BulkCandidate[] }>(`${BASE}/bulk?${sp.toString()}`);
}

export function enqueueAnonymizerBulk(input: {
  entityType: AnonymizerEntityType;
  entityIds: string[];
  fieldRules: AnonymizerFieldRule[];
}) {
  return call<BulkResult>(`${BASE}/bulk`, {
    method: 'POST',
    headers: csrf(),
    body: JSON.stringify(input),
  });
}

const PRESETS_BASE = `${BASE}/presets`;

export function listAnonymizerPresets() {
  return call<{ system: AnonymizerSystemPreset[]; custom: AnonymizerPreset[] }>(PRESETS_BASE);
}

export function previewAnonymizerPresetRule(rule: string) {
  return call<{ rule: string; value: string }>(`${PRESETS_BASE}?preview=1&rule=${encodeURIComponent(rule)}`);
}

export function createAnonymizerPreset(input: { name: string; description?: string; rule: string; icon?: string }) {
  return call<AnonymizerPreset>(PRESETS_BASE, {
    method: 'POST',
    headers: csrf(),
    body: JSON.stringify(input),
  });
}

export function getAnonymizerPreset(id: string) {
  return call<AnonymizerPreset>(`${PRESETS_BASE}/${id}`);
}

export function updateAnonymizerPreset(id: string, body: { name?: string; description?: string | null; rule?: string; icon?: string | null }) {
  return call<AnonymizerPreset>(`${PRESETS_BASE}/${id}`, {
    method: 'PATCH',
    headers: csrf(),
    body: JSON.stringify(body),
  });
}

export function deleteAnonymizerPreset(id: string) {
  return call<{ ok: true }>(`${PRESETS_BASE}/${id}`, {
    method: 'DELETE',
    headers: csrf(),
  });
}
