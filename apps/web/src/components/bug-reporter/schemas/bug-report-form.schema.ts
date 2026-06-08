import { z } from 'zod';
import { BugReportSeveritySchema } from '@ga10/shared';

export const bugReportFormSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(10).max(5000),
  steps: z.string().trim().max(5000).optional().default(''),
  severity: BugReportSeveritySchema,
});

export type BugReportFormValues = z.infer<typeof bugReportFormSchema>;

export const DEFAULT_BUG_REPORT_FORM: BugReportFormValues = {
  title: '',
  description: '',
  steps: '',
  severity: 'medium',
};
