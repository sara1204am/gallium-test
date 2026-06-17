import { z } from 'zod';
import { createListQuerySchema } from './list-query';

export const systemLogQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  userId: z.string().optional(),
  endpoint: z.string().max(255).optional(),
  statusCode: z.coerce.number().int().optional(),
  actionType: z.string().max(100).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

// Audit access log list query: shared toolkit params (cursor/limit/sort/search/
// filter) plus the audit-specific simple filters. `sort` and the advanced
// `filter` (base64 FilterGroupDto[]) are resolved server-side via the toolkit.
export const auditLogQuerySchema = createListQuerySchema({
  filters: {
    userId: z.string().optional(),
    logType: z.string().max(100).optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
  },
});

export type AuditLogListQuery = z.infer<typeof auditLogQuerySchema>;

export const appLogQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  userId: z.string().optional(),
  module: z.string().max(100).optional(),
  level: z.enum(['trace', 'debug', 'info', 'warn', 'error']).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const entityAuditLogQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  userId: z.string().optional(),
  model: z.string().max(80).optional(),
  entityId: z.string().max(50).optional(),
  operation: z.string().max(20).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

// ─── Monitoring log sources (/admin/logs new tabs) ────────────────────────────
// Each mirrors `systemLogQuerySchema`: cursor + coerced limit + ISO from/to,
// plus the per-source simple filters consumed by `monitoring-log.repository`.

export const authLogQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  userId: z.string().optional(),
  actionType: z.string().optional(),
  status: z.string().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const dmsLogQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  userId: z.string().optional(),
  actionType: z.string().optional(),
  model: z.string().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const aiUsageLogQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  userId: z.string().optional(),
  feature: z.string().optional(),
  surface: z.string().optional(),
  status: z.string().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const commsLogQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  userId: z.string().optional(),
  actionType: z.string().optional(),
  direction: z.string().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const libraryLogQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  userId: z.string().optional(),
  actionType: z.string().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const anonymizerLogQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: z.string().optional(),
  entityType: z.string().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const retentionLogQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  policyId: z.string().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

// AUTH-005: admin "Active sessions" browser. Mirrors the other log query
// schemas (cursor + limit + kind/userId/beneficiaryId filters).
export const sessionQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  kind: z.enum(['STAFF', 'PORTAL']).optional(),
  userId: z.string().max(50).optional(),
  beneficiaryId: z.string().max(50).optional(),
});

// AUTH-005: admin revoke body — single familyId + reason. The reason is
// stored verbatim in `session.revokedReason` (capped at 50 chars to match
// the column width).
export const sessionRevokeBodySchema = z.object({
  familyId: z.string().min(1).max(50),
  reason: z.string().min(1).max(50),
});

// Archive-and-delete (purge) of log rows by date range. The chosen `model` maps
// to the table of the tab being viewed; the matching rows are written to a
// physical JSON archive in object storage before being deleted. Super-admin only.
export const LOG_PURGE_MODELS = [
  'system_log',
  'unified_application_log',
  'audit_access_log',
  'user_login_log',
  'entity_audit_log',
  'session',
  'dms_log',
  'library_log',
  'comms_log',
  'ai_prompt_log',
  'anonymizer_log',
  'retention_audit_log',
] as const;

export const logPurgeBodySchema = z.object({
  model: z.enum(LOG_PURGE_MODELS),
  from: z.string().datetime(),
  to: z.string().datetime(),
  fileName: z.string().min(1).max(200),
  reason: z.string().min(3).max(1000),
});

export type LogPurgeBody = z.infer<typeof logPurgeBodySchema>;

// List the deletion-archive registry, optionally scoped to one source model.
export const logArchivesQuerySchema = z.object({
  model: z.enum(LOG_PURGE_MODELS).optional(),
});
