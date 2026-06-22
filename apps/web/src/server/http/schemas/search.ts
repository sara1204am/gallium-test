import { z } from 'zod';

export const semanticSearchSchema = z
  .object({
    q: z.string().min(1).max(500),
    // Generous hard ceiling only — the EFFECTIVE default + cap are the
    // configurable `search_default_limit` (20) / `search_max_limit` (50),
    // applied in the route handler (unifies the old 50/100 disagreement).
    limit: z.coerce.number().int().min(1).max(500).optional(),
    entityTypes: z.array(z.string().max(50)).max(10).optional(),
    officeId: z.string().max(50).optional(),
  })
  .strict();

export type SemanticSearchInput = z.infer<typeof semanticSearchSchema>;
