import { z } from 'zod';
import { createListQuerySchema } from './list-query';

// List-query schema for `GET /api/dms`, built from the shared list-query
// builder (cursor/limit/sort/search/filter) plus the dms-specific simple
// filters (category + model/modelId scoping). Mirrors `schemas/beneficiary`.
export const dmsListQuerySchema = createListQuerySchema({
  filters: {
    // `category` is the client-facing alias for the `categoryCt` column.
    category: z.string().max(100).optional(),
    model: z.string().max(100).optional(),
    modelId: z.string().max(50).optional(),
  },
});

export type DmsListQuery = z.infer<typeof dmsListQuerySchema>;
