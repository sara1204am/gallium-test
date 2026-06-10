// Zod schemas for the Alerts API. Mirrors the prototype's validation rules:
// title ≤100, content ≤10,000, ≥1 recipient, 'all' is mutually exclusive.
import { z } from 'zod';

const ID = z.string().min(1).max(50);

export const alertRecipientSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('all') }).strict(),
  z.object({ type: z.literal('user'), id: ID }).strict(),
  z.object({ type: z.literal('role'), id: ID }).strict(),
  z.object({ type: z.literal('office'), id: ID }).strict(),
]);
export type AlertRecipientInputDto = z.infer<typeof alertRecipientSchema>;

const recipientsField = z
  .array(alertRecipientSchema)
  .min(1, 'recipients_required')
  .refine((rs) => !(rs.some((r) => r.type === 'all') && rs.length > 1), {
    message: 'all_exclusive',
  });

export const alertCreateSchema = z
  .object({
    title: z.string().trim().min(1, 'title_required').max(100, 'title_max'),
    content: z.string().trim().min(1, 'content_required').max(10000, 'content_max'),
    type: z.number().int().min(1).max(4).default(1),
    priority: z.number().int().min(1).max(3).default(1),
    scheduledAt: z.string().datetime().nullable().optional(),
    recipients: recipientsField,
    // Optional polymorphic binding (A1) — e.g. entityModel='beneficiary'.
    entityModel: z.string().max(50).nullable().optional(),
    entityId: z.string().max(50).nullable().optional(),
  })
  .strict();
export type AlertCreateDto = z.infer<typeof alertCreateSchema>;

export const alertEditSchema = z
  .object({
    title: z.string().trim().min(1, 'title_required').max(100, 'title_max').optional(),
    content: z.string().trim().min(1, 'content_required').max(10000, 'content_max').optional(),
    type: z.number().int().min(1).max(4).optional(),
    priority: z.number().int().min(1).max(3).optional(),
    scheduledAt: z.string().datetime().nullable().optional(),
    recipients: recipientsField.optional(),
  })
  .strict();
export type AlertEditDto = z.infer<typeof alertEditSchema>;

// Filters mirror the prototype list toolbar: type / priority / status / search.
// (No createdBy or date-range — those are not in the prototype.)
export const alertListQuerySchema = z
  .object({
    cursor: z.string().min(1).max(50).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    type: z.coerce.number().int().min(1).max(4).optional(),
    priority: z.coerce.number().int().min(1).max(3).optional(),
    sent: z.enum(['true', 'false']).optional(),
    search: z.string().trim().max(200).optional(),
  })
  .strict();
export type AlertListQueryDto = z.infer<typeof alertListQuerySchema>;

export const alertBulkSchema = z
  .object({
    ids: z.array(ID).min(1).max(200),
  })
  .strict();
export type AlertBulkDto = z.infer<typeof alertBulkSchema>;
