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
