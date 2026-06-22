import { z } from 'zod';

// ── Document types (dms_def) ─────────────────────────────────────────────────
export const docTypeCreateSchema = z
  .object({ name: z.string().min(1).max(100), description: z.string().max(20000).optional().nullable() })
  .strict();
export const docTypeUpdateSchema = z
  .object({ name: z.string().min(1).max(100).optional(), description: z.string().max(20000).optional().nullable() })
  .strict();

export const requiredDocAttachSchema = z.object({ dmsDefId: z.string().min(1).max(50) }).strict();

// ── Activity events / hours ──────────────────────────────────────────────────
const hoursKind = z.enum(['direct', 'indirect']);

export const activityEventCreateSchema = z
  .object({
    activityId: z.string().min(1).max(50),
    centerId: z.string().max(50).optional().nullable(),
    serviceId: z.string().max(50).optional().nullable(),
    specialistId: z.string().max(50).optional().nullable(),
    specialistIds: z.array(z.string().min(1).max(50)).max(20).optional(),
    hours: z.number().min(0).max(9999),
    hoursKind: hoursKind.default('direct'),
    eventDate: z.string().datetime().optional(),
    notes: z.string().max(20000).optional().nullable(),
    deliveryMode: z.string().max(40).optional().nullable(),
    locationDetail: z.string().max(200).optional().nullable(),
  })
  .strict();

export const activityEventBatchSchema = activityEventCreateSchema
  .omit({})
  .extend({ beneficiaryIds: z.array(z.string().min(1).max(50)).min(1).max(200) })
  .strict();

export type DocTypeCreateInput = z.infer<typeof docTypeCreateSchema>;
export type DocTypeUpdateInput = z.infer<typeof docTypeUpdateSchema>;
export type ActivityEventCreateInput = z.infer<typeof activityEventCreateSchema>;
export type ActivityEventBatchInput = z.infer<typeof activityEventBatchSchema>;
