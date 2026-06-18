import { z } from 'zod';

export const contactUpsertSchema = z
  .object({
    firstName: z.string().min(1).max(100),
    lastName: z.string().min(1).max(100),
    relationship: z.string().min(1).max(50),
    primaryContact: z.boolean().default(false),
    phone: z.string().max(50).optional().nullable(),
    email: z.string().email().max(100).optional().nullable(),
    notes: z.string().max(20000).optional().nullable(),
  })
  .strict();

export type ContactUpsertInput = z.infer<typeof contactUpsertSchema>;
