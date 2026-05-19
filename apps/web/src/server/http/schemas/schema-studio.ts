// Zod schemas for the /api/admin/schema-studio surface.
// All routes also enforce NODE_ENV === 'development' (the studio is dev-only).
import { z } from 'zod';

export const createDraftSchema = z
  .object({
    name: z.string().min(1).max(150),
    description: z.string().max(2000).optional(),
    nlPrompt: z.string().min(1).max(4000),
  })
  .strict();
export type CreateDraftInput = z.infer<typeof createDraftSchema>;

export const applyDraftSchema = z
  .object({
    /** Required when the diff contains destructive ops. */
    destructiveOk: z.boolean().optional().default(false),
    /** Skip the actual filesystem write — return the rendered files for review. */
    dryRun: z.boolean().optional().default(false),
  })
  .strict();
export type ApplyDraftInput = z.infer<typeof applyDraftSchema>;

export const seedRowsSchema = z
  .object({
    modelName: z.string().min(1).max(100),
    hint: z.string().max(500).optional(),
  })
  .strict();
export type SeedRowsInput = z.infer<typeof seedRowsSchema>;
