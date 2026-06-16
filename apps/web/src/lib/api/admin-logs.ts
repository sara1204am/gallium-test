// TanStack Query wrappers for the /admin/logs dashboard.
// Cursor-based pagination — each query keys on `cursor` and the filter set.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from './auth';
import type { SystemLogRow, AuditLogRow, AppLogRow, LogActor } from './logs';

async function call<T>(path: string): Promise<T> {
  const res = await fetch(path, { credentials: 'include' });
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

function buildQuery(params: Record<string, string | number | undefined>): URLSearchParams {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') q.set(k, String(v));
  }
  return q;
}

export type EntityLogRow = {
  id: string;
  createdAt: string;
  model: string;
  entityId: string;
  operation: string;
  userId: string | null;
  diffJson: unknown;
  actor: LogActor | null;
};

export type AiInsightMetadata = {
  summary?: string;
  anomalies?: Array<{ type: string; description: string }>;
  topModules?: Array<{ module: string; count: number }>;
  dateRange?: { from: string; to: string };
};

export type AiInsightRow = {
  id: string;
  createdAt: string;
  module: string;
  actionType: string;
  level: string | null;
  metadata: AiInsightMetadata | null;
};

export interface SystemLogFilters {
  cursor?: string;
  limit?: number;
  userId?: string;
  endpoint?: string;
  statusCode?: number;
  actionType?: string;
  from?: string;
  to?: string;
}

export interface AuditLogFilters {
  cursor?: string;
  limit?: number;
  userId?: string;
  logType?: string;
  from?: string;
  to?: string;
}

export interface AppLogFilters {
  cursor?: string;
  limit?: number;
  userId?: string;
  module?: string;
  level?: string;
  from?: string;
  to?: string;
}

export interface EntityLogFilters {
  cursor?: string;
  limit?: number;
  userId?: string;
  model?: string;
  entityId?: string;
  operation?: string;
  from?: string;
  to?: string;
}

type Page<R> = { rows: R[]; nextCursor: string | null };

export function useSystemLogs(filters: SystemLogFilters) {
  return useQuery<Page<SystemLogRow>>({
    queryKey: ['admin-logs', 'system', filters],
    queryFn: () => call(`/api/admin/logs/system?${buildQuery(filters as Record<string, string | number | undefined>)}`),
    placeholderData: (prev) => prev,
  });
}

export function useAuditLogs(filters: AuditLogFilters) {
  return useQuery<Page<AuditLogRow>>({
    queryKey: ['admin-logs', 'audit', filters],
    queryFn: () => call(`/api/admin/logs/audit?${buildQuery(filters as Record<string, string | number | undefined>)}`),
    placeholderData: (prev) => prev,
  });
}

export function useAppLogs(filters: AppLogFilters) {
  return useQuery<Page<AppLogRow>>({
    queryKey: ['admin-logs', 'app', filters],
    queryFn: () => call(`/api/admin/logs/app?${buildQuery(filters as Record<string, string | number | undefined>)}`),
    placeholderData: (prev) => prev,
  });
}

export function useEntityLogs(filters: EntityLogFilters) {
  return useQuery<Page<EntityLogRow>>({
    queryKey: ['admin-logs', 'entity', filters],
    queryFn: () => call(`/api/admin/logs/entity?${buildQuery(filters as Record<string, string | number | undefined>)}`),
    placeholderData: (prev) => prev,
  });
}

export function useAiInsight() {
  return useQuery<{ insight: AiInsightRow | null }>({
    queryKey: ['admin-logs', 'ai-insight'],
    queryFn: () => call('/api/admin/logs/ai-insights'),
    staleTime: 60_000,
  });
}

// ─── AUTH-005 — Active sessions ────────────────────────────────────────────────

export type SessionRow = {
  id: string;
  familyId: string;
  userId: string | null;
  beneficiaryId: string | null;
  kind: 'STAFF' | 'PORTAL';
  userAgent: string | null;
  ipHash: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  revokedAt: string | null;
  revokedReason: string | null;
  user: { id: string; email: string | null; username: string | null; firstName: string | null; lastName: string | null } | null;
  beneficiary: { id: string; email: string | null; username: string | null; firstName: string | null; lastName: string | null } | null;
};

export interface SessionLogFilters {
  cursor?: string;
  limit?: number;
  kind?: 'STAFF' | 'PORTAL';
  userId?: string;
  beneficiaryId?: string;
}

export function useSessionLog(filters: SessionLogFilters) {
  return useQuery<{ rows: SessionRow[]; nextCursor: string | null }>({
    queryKey: ['admin-logs', 'sessions', filters],
    queryFn: () =>
      call(`/api/admin/logs/sessions?${buildQuery(filters as Record<string, string | number | undefined>)}`),
    placeholderData: (prev) => prev,
  });
}

export function useRevokeSession() {
  const qc = useQueryClient();
  return useMutation<
    { revokedSession: boolean; revokedRefreshTokens: number; session: SessionRow },
    ApiError,
    { familyId: string; reason: string }
  >({
    mutationFn: async (body) => {
      const res = await fetch('/api/admin/logs/sessions', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json', 'x-csrf-token': readCsrf() },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      const text = await res.text();
      let parsed: unknown = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = text;
        }
      }
      if (!res.ok) {
        const err = (parsed as { error?: { code?: string } } | null)?.error;
        throw new ApiError(res.status, err?.code ?? 'http_error');
      }
      return parsed as { revokedSession: boolean; revokedRefreshTokens: number; session: SessionRow };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-logs', 'sessions'] });
    },
  });
}

// ─── Archive & delete logs by date range ───────────────────────────────────────

export function useArchiveDeleteLogs() {
  const qc = useQueryClient();
  return useMutation<
    { deletedCount: number; archiveKey: string; fileName: string; downloadUrl: string },
    ApiError,
    { model: string; moduleId: string; from: string; to: string; fileName: string; reason: string }
  >({
    mutationFn: async (body) => {
      const res = await fetch('/api/admin/logs/purge', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': readCsrf() },
        credentials: 'include',
        body: JSON.stringify({
          model: body.model,
          from: body.from,
          to: body.to,
          fileName: body.fileName,
          reason: body.reason,
        }),
      });
      const text = await res.text();
      let parsed: unknown = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = text;
        }
      }
      if (!res.ok) {
        const err = (parsed as { error?: { code?: string } } | null)?.error;
        throw new ApiError(res.status, err?.code ?? 'http_error');
      }
      return parsed as { deletedCount: number; archiveKey: string; fileName: string; downloadUrl: string };
    },
    onSuccess: (_d, vars) => {
      void qc.invalidateQueries({ queryKey: [vars.moduleId, 'list'] });
      void qc.invalidateQueries({ queryKey: ['admin-logs', 'archives'] });
    },
  });
}

// ─── Deletion archives (audit trail of past archive-and-delete purges) ──────────

export interface DeletionArchive {
  id: string;
  model: string;
  fromDate: string;
  toDate: string;
  deletedCount: number;
  fileName: string;
  reason: string;
  createdAt: string;
  actor: { id: string; name: string; email: string | null } | null;
  downloadUrl: string;
}

export function useDeletionArchives(enabled: boolean, model?: string) {
  return useQuery<{ items: DeletionArchive[] }>({
    queryKey: ['admin-logs', 'archives', model ?? 'all'],
    queryFn: () =>
      call(`/api/admin/logs/archives${model ? `?model=${encodeURIComponent(model)}` : ''}`),
    enabled,
    staleTime: 0,
  });
}

function readCsrf(): string {
  if (typeof document === 'undefined') return '';
  const m = document.cookie.match(/(?:^|;\s*)ga10_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1] ?? '') : '';
}
