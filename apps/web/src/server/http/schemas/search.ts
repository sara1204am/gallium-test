import { z } from 'zod';

export const semanticSearchSchema = z
  .object({
    q: z.string().min(1).max(500),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    entityTypes: z.array(z.string().max(50)).max(10).optional(),
    officeId: z.string().max(50).optional(),
  })
  .strict();

export type SemanticSearchInput = z.infer<typeof semanticSearchSchema>;
