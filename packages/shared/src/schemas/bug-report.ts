// GA10 Task 3 — Shared types for the bug-report admin review UI.
// Only contracts that BOTH the web admin UI and downstream tooling (e.g.
// future MCP server) need to agree on belong here. Web-only shapes stay in
// `apps/web/src/server/http/schemas/bug-reports.ts`.
import { z } from 'zod';

export const BugReportStatusSchema = z.enum([
  'open',
  'in_progress',
  'resolved',
  'closed',
]);
export type BugReportStatus = z.infer<typeof BugReportStatusSchema>;

export const BugReportSeveritySchema = z.enum(['low', 'medium', 'high']);
export type BugReportSeverity = z.infer<typeof BugReportSeveritySchema>;

// Allowed status transitions enforced both client- and server-side.
// `open` → in_progress | closed
// `in_progress` → resolved | closed
// `resolved` → closed | open (reopen)
// `closed` → open (reopen)
export const BUG_REPORT_ALLOWED_TRANSITIONS: Record<BugReportStatus, readonly BugReportStatus[]> = {
  open: ['in_progress', 'closed'],
  in_progress: ['resolved', 'closed'],
  resolved: ['closed', 'open'],
  closed: ['open'],
};
