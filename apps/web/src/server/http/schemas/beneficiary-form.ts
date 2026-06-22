// Zod schemas for /api/beneficiaries/[id]/forms — the beneficiary Forms tab
// assignment workflow (REQ-26). The runtime model `beneficiary_form_assignment`
// is unchanged from master.
import { z } from 'zod';

export const assignFormSchema = z
  .object({
    formDefinitionId: z.string().min(1).max(50),
    /** ISO date/datetime; coerced to a Date. Optional — no due date. */
    dueAt: z.coerce.date().nullable().optional(),
    note: z.string().max(2000).nullable().optional(),
  })
  .strict();
export type AssignFormBody = z.infer<typeof assignFormSchema>;

export const updateAssignmentSchema = z
  .object({
    /** Only `completed` is settable from the client today. */
    status: z.literal('completed'),
  })
  .strict();
export type UpdateAssignmentBody = z.infer<typeof updateAssignmentSchema>;

// ─── Sub-project C: approval workflow bodies ──────────────────────────────────

/** Body for POST .../draft and POST .../submit */
export const formValuesSchema = z
  .object({
    values: z.record(z.string(), z.unknown()),
  })
  .strict();
export type FormValuesBody = z.infer<typeof formValuesSchema>;

/** Body for POST .../approve */
export const approveFormSchema = z
  .object({
    comment: z.string().optional(),
  })
  .strict();
export type ApproveFormBody = z.infer<typeof approveFormSchema>;

/** Body for POST .../reject */
export const rejectFormSchema = z
  .object({
    reason: z.string().min(1),
  })
  .strict();
export type RejectFormBody = z.infer<typeof rejectFormSchema>;

/** Query for GET /api/forms/pending-validation */
export const pendingValidationQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();
export type PendingValidationQuery = z.infer<typeof pendingValidationQuerySchema>;
