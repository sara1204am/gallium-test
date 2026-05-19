import { z } from 'zod';

export const alertListQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  type: z.coerce.number().int().min(1).max(4).optional(),
  sent: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});

// A single recipient entry — discriminated by type.
// 'all' has no id (broadcast). The others require a non-empty string ≤50 chars
// (mirrors @db.VarChar(50); seeded rows may use non-UUID ids like seed-role-admin-…).
export const alertRecipientSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('all') }),
  z.object({ type: z.literal('user'),   id: z.string().min(1).max(50) }),
  z.object({ type: z.literal('role'),   id: z.string().min(1).max(50) }),
  z.object({ type: z.literal('office'), id: z.string().min(1).max(50) }),
]);

export type AlertRecipientInput = z.infer<typeof alertRecipientSchema>;

export const alertCreateSchema = z
  .object({
    title:       z.string().min(1).max(100),
    content:     z.string().min(1).max(10000),
    priority:    z.number().int().min(1).max(3).default(1),
    type:        z.number().int().min(1).max(4).default(1),
    scheduledAt: z.string().datetime().optional(),
    // At least one recipient required; 'all' is mutually exclusive with others.
    recipients: z
      .array(alertRecipientSchema)
      .min(1, 'At least one recipient is required')
      .refine(
        (arr) => {
          const hasAll = arr.some((r) => r.type === 'all');
          return !hasAll || arr.length === 1;
        },
        { message: "'all' recipient cannot be combined with other recipients" },
      ),
  })
  .strict();
