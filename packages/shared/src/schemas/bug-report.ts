import { z } from 'zod';

export const BugReportStatusSchema = z.enum([
  'open',
  'in_progress',
  'resolved',
  'closed',
  'escalated',
]);
export type BugReportStatus = z.infer<typeof BugReportStatusSchema>;

export const BugReportSeveritySchema = z.enum(['low', 'medium', 'high']);
export type BugReportSeverity = z.infer<typeof BugReportSeveritySchema>;

export const BugReportPrioritySchema = z.enum(['low', 'medium', 'high', 'critical']);
export type BugReportPriority = z.infer<typeof BugReportPrioritySchema>;

export const BUG_REPORT_ALLOWED_TRANSITIONS: Record<BugReportStatus, readonly BugReportStatus[]> = {
  open: ['in_progress', 'closed', 'escalated'],
  in_progress: ['resolved', 'closed', 'escalated'],
  escalated: ['in_progress', 'closed'],
  resolved: ['closed', 'open'],
  closed: ['open'],
};

export function isValidBugReportTransition(
  from: BugReportStatus,
  to: BugReportStatus,
): boolean {
  return (BUG_REPORT_ALLOWED_TRANSITIONS[from] ?? []).includes(to);
}

export const consoleErrorEntrySchema = z
  .object({
    type: z.enum(['js-error', 'unhandled-promise', 'console-error']),
    message: z.string().max(2000),
    stack: z.string().max(4000).default(''),
    timestamp: z.number().int().nonnegative(),
  })
  .strict();
export type ConsoleErrorEntry = z.infer<typeof consoleErrorEntrySchema>;

export const recentActionEntrySchema = z.record(z.string(), z.unknown());

export const bugReportSubmitMetaSchema = z
  .object({
    title: z.string().min(1).max(120),
    description: z.string().min(10).max(5000),
    steps: z.string().max(5000).optional(),
    severity: BugReportSeveritySchema,
    pageUrl: z.string().max(2000).default(''),
    userAgent: z.string().max(500).default(''),
    recentActions: z.array(recentActionEntrySchema).max(50).default([]),
    consoleErrors: z.array(consoleErrorEntrySchema).max(20).default([]),
  })
  .strict();
export type BugReportSubmitMeta = z.infer<typeof bugReportSubmitMetaSchema>;

export const bugReportListFiltersSchema = z
  .object({
    status: BugReportStatusSchema.optional(),
    severity: BugReportSeveritySchema.optional(),
    priority: BugReportPrioritySchema.optional(),
    dateFrom: z.string().datetime().optional(),
    dateTo: z.string().datetime().optional(),
    userId: z.string().max(64).optional(),
    title: z.string().max(255).optional(),
    hasAssignment: z.coerce.boolean().optional(),
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();
export type BugReportListFilters = z.infer<typeof bugReportListFiltersSchema>;

export const bugReportCommentCreateSchema = z
  .object({
    content: z.string().min(1).max(5000),
  })
  .strict();
export type BugReportCommentCreate = z.infer<typeof bugReportCommentCreateSchema>;

export const bugReportAssignSchema = z
  .object({
    assigneeEmail: z.string().email().max(255),
    assigneeName: z.string().min(1).max(255).optional(),
  })
  .strict();
export type BugReportAssign = z.infer<typeof bugReportAssignSchema>;

export const bugReportUpdateSchema = z
  .object({
    status: BugReportStatusSchema.optional(),
    priority: BugReportPrioritySchema.optional(),
    duplicateOf: z.string().max(50).nullable().optional(),
  })
  .strict();
export type BugReportUpdate = z.infer<typeof bugReportUpdateSchema>;

export const bugReportBatchUpdateSchema = z
  .object({
    ids: z.array(z.string().min(1).max(50)).min(1).max(100),
    status: BugReportStatusSchema,
  })
  .strict();
export type BugReportBatchUpdate = z.infer<typeof bugReportBatchUpdateSchema>;

export const bugReportExportQuerySchema = z
  .object({
    format: z.enum(['csv', 'pdf']),
    status: BugReportStatusSchema.optional(),
    severity: BugReportSeveritySchema.optional(),
    priority: BugReportPrioritySchema.optional(),
    dateFrom: z.string().datetime().optional(),
    dateTo: z.string().datetime().optional(),
    hasAssignment: z.coerce.boolean().optional(),
    ids: z.string().optional(),
  })
  .strict();
export type BugReportExportQuery = z.infer<typeof bugReportExportQuerySchema>;

export const bugReportAnalyticsGenerateSchema = z
  .object({
    dateFrom: z.string().datetime().optional(),
    dateTo: z.string().datetime().optional(),
  })
  .strict();
export type BugReportAnalyticsGenerate = z.infer<typeof bugReportAnalyticsGenerateSchema>;
