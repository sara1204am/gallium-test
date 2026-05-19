import { z } from 'zod';

export const reportDefinitionCreateSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  queryKey: z.string().min(1).max(100),
  canvas: z.record(z.unknown()).default({}),
});

export const reportDefinitionUpdateSchema = z
  .object({
    name: z.string().min(1).max(200),
    description: z.string().max(2000),
    queryKey: z.string().min(1).max(100),
    canvas: z.record(z.unknown()),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one field required' });

export const reportDefinitionListSchema = z.object({
  cursor: z.string().max(50).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(['draft', 'published']).optional(),
});

export type ReportDefinitionCreateInput = z.infer<typeof reportDefinitionCreateSchema>;
export type ReportDefinitionUpdateInput = z.infer<typeof reportDefinitionUpdateSchema>;
