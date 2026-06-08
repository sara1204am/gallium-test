// Zod schemas for /api/admin/marketplace.
import { z } from 'zod';

export const listMarketplaceQuerySchema = z
  .object({
    q: z.string().max(200).optional(),
    tag: z.string().max(40).optional(),
    status: z.enum(['active', 'archived']).optional(),
    take: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListMarketplaceQuery = z.infer<typeof listMarketplaceQuerySchema>;

export const publishListingSchema = z
  .object({
    formDefinitionId: z.string().min(1).max(50),
    title: z.string().min(1).max(200).optional(),
    summary: z.string().max(2000).optional(),
    /** Skip the AI call (use defaults — useful when re-publishing after manual edit). */
    skipAi: z.boolean().optional().default(false),
  })
  .strict();
export type PublishListingInput = z.infer<typeof publishListingSchema>;

export const assignListingSchema = z
  .object({
    scopeKind: z.enum(['office', 'role', 'portal', 'global']),
    scopeValue: z.string().min(1).max(100).nullable().optional(),
    pinnedVersion: z.number().int().min(1).optional(),
  })
  .strict()
  .refine(
    (v) => v.scopeKind === 'global' ? v.scopeValue == null : !!v.scopeValue,
    { message: 'scopeValue is required unless scopeKind is "global"' },
  );
export type AssignListingInput = z.infer<typeof assignListingSchema>;

// Shape we serialize for export / accept for import. Keep additive-only so
// .ga10form files made today still load tomorrow.
export const ga10formSchema = z
  .object({
    schemaVersion: z.literal(1),
    listing: z.object({
      title: z.string().min(1).max(200),
      summary: z.string().max(2000).optional(),
      tags: z.array(z.string()).max(20),
      qualityScore: z.number().min(0).max(1).optional(),
      gaps: z.array(z.string()).max(20).optional(),
      workflowSignal: z.number().min(0).max(1).optional(),
    }),
    // `fields` IS the form schema. In the Form Engine redesign per-field config
    // (validation/calc/dependency/NL blocks) lives INSIDE each field object —
    // there is no separate `form_field_config` table or `fieldConfigs` array
    // anymore. Exporting/importing `fields` therefore round-trips the full form
    // including its per-field config.
    form: z.object({
      slug: z.string().min(1).max(100),
      name: z.string().min(1).max(150),
      description: z.string().max(2000).nullable().optional(),
      version: z.number().int().min(1),
      fields: z.array(z.record(z.unknown())),
    }),
  })
  // NOT `.strict()`: legacy `.ga10form` files (schemaVersion 1) carried a
  // top-level `fieldConfigs` array. We tolerate and ignore it so older exports
  // still import — the contract stays additive-only.
  .passthrough();
export type Ga10FormPayload = z.infer<typeof ga10formSchema>;

export const importListingSchema = z
  .object({
    payload: ga10formSchema,
    /** Force a new slug if the imported one already exists. */
    forceNewSlug: z.boolean().optional().default(false),
  })
  .strict();
export type ImportListingInput = z.infer<typeof importListingSchema>;
