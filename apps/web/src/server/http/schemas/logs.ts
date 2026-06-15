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
