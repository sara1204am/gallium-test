import { z } from 'zod';
import {
  BugReportStatusSchema,
  BugReportSeveritySchema,
  BugReportPrioritySchema,
} from '@ga10/shared';

export const bugReportSubmitMetaSchema = z.object({
  title: z.string().min(1).max(120),
  description: z.string().min(10).max(5000),
  steps: z.string().max(5000).optional(),
  severity: BugReportSeveritySchema,
  pageUrl: z.string().max(2000),
  userAgent: z.string().max(500),
  recentActions: z.array(z.unknown()).max(50),
  consoleErrors: z
    .array(
      z.object({
        type: z.string(),
        message: z.string().max(2000),
        stack: z.string().max(4000).optional(),
        timestamp: z.string().optional(),
      }),
    )
    .max(20),
});

export const bugReportQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: BugReportStatusSchema.optional(),
  severity: BugReportSeveritySchema.optional(),
  priority: BugReportPrioritySchema.optional(),
  userId: z.string().max(50).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  title: z.string().optional(),
  hasAssignment: z.boolean().optional(),
});

export type BugReportQuery = z.infer<typeof bugReportQuerySchema>;

export const bugReportStatusUpdateSchema = z.object({
  status: BugReportStatusSchema,
});

export type BugReportStatusUpdate = z.infer<typeof bugReportStatusUpdateSchema>;

export const bugReportCommentSchema = z.object({
  content: z.string().min(1).max(5000),
});

export const bugReportAssignSchema = z.object({
  assigneeEmail: z.string().email(),
  assigneeName: z.string().max(255).optional(),
});

export const bugReportBatchSchema = z.object({
  ids: z.array(z.string().uuid()),
  status: BugReportStatusSchema,
});

export const bugReportExportQuerySchema = bugReportQuerySchema.extend({
  format: z.enum(['csv', 'pdf']),
});
