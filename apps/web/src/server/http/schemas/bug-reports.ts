import { z } from 'zod';
import {
  BugReportStatusSchema,
  BugReportSeveritySchema,
  BugReportPrioritySchema,
  bugReportSubmitMetaSchema,
  bugReportListFiltersSchema,
  bugReportCommentCreateSchema,
  bugReportAssignSchema,
  bugReportUpdateSchema,
  bugReportBatchUpdateSchema,
  bugReportExportQuerySchema,
  bugReportAnalyticsGenerateSchema,
} from '@ga10/shared';

export {
  BugReportStatusSchema,
  BugReportSeveritySchema,
  BugReportPrioritySchema,
  bugReportSubmitMetaSchema,
  bugReportListFiltersSchema,
  bugReportCommentCreateSchema,
  bugReportAssignSchema,
  bugReportUpdateSchema,
  bugReportBatchUpdateSchema,
  bugReportExportQuerySchema,
  bugReportAnalyticsGenerateSchema,
};

export const bugReportRecentQuerySchema = z
  .object({
    pageUrl: z.string().min(1).max(2000),
    hours: z.coerce.number().int().min(1).max(720).default(24),
  })
  .strict();
export type BugReportRecentQuery = z.infer<typeof bugReportRecentQuerySchema>;

export const bugReportUserListQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict();
export type BugReportUserListQuery = z.infer<typeof bugReportUserListQuerySchema>;
