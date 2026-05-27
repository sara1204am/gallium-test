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
