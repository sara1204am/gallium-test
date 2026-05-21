import { z } from 'zod';

export const libraryEditSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(2000).nullable().optional(),
  categoryCt: z.string().max(100).nullable().optional(),
  tags: z.array(z.string().max(50)).max(20).nullable().optional(),
  url: z.string().url().max(2000).or(z.literal('')).nullable().optional(),
  expiresAt: z.date().nullable().optional(),
});

export type LibraryEditFormData = z.infer<typeof libraryEditSchema>;
