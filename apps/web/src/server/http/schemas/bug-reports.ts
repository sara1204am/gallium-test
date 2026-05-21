// GA10 Task 3 — Zod schemas for the admin bug-report endpoints.
//
// Strict shape matches the Prisma `bug_report` model + the four UI filter
// dimensions (status / severity / userId / date range) and the four
// supported workflow transitions (open → in_progress → resolved → closed,
// plus closed → open reopen).
import { z } from 'zod';

export const BUG_REPORT_STATUSES = ['open', 'in_progress', 'resolved', 'closed'] as const;
export const BUG_REPORT_SEVERITIES = ['low', 'medium', 'high'] as const;
export const BUG_REPORT_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;

export const bugReportStatusSchema = z.enum(BUG_REPORT_STATUSES);
export const bugReportSeveritySchema = z.enum(BUG_REPORT_SEVERITIES);
export const bugReportPrioritySchema = z.enum(BUG_REPORT_PRIORITIES);

export const bugReportQuerySchema = z
  .object({
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    status: bugReportStatusSchema.optional(),
    severity: bugReportSeveritySchema.optional(),
    priority: bugReportPrioritySchema.optional(),
    userId: z.string().max(50).optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
  })
  .strict();

export type BugReportQuery = z.infer<typeof bugReportQuerySchema>;

export const bugReportStatusUpdateSchema = z
  .object({
    status: bugReportStatusSchema,
  })
  .strict();

export type BugReportStatusUpdate = z.infer<typeof bugReportStatusUpdateSchema>;
