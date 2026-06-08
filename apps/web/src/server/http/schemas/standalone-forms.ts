// Zod schemas for /api/admin/standalone-forms (authoring) and the public
// submit endpoint.
//
// AI NOTE: master's `createStandaloneSchema` took a natural-language
// `description` that the LLM turned into a form. That AI path is Phase 8
// (TODO(form-redesign Phase 8) in the service). Authoring now binds a
// standalone to an EXISTING published `form_definition`.
import { z } from 'zod';

const PLACEMENT_KINDS = ['inline', 'modal-button', 'sidebar-panel', 'widget', 'dedicated-page'] as const;

export const createStandaloneSchema = z
  .object({
    /** Existing published form_definition to surface as a standalone. */
    formDefinitionId: z.string().min(1).max(50),
    /** Override the standalone's display name (defaults to the form's name). */
    name: z.string().min(1).max(200).optional(),
    description: z.string().max(2000).optional(),
    portalVisible: z.boolean().optional().default(false),
    anonymousAllowed: z.boolean().optional().default(false),
    /** Role that receives auto-routing alerts for submissions. */
    alertTargetRole: z.string().max(100).optional(),
    activationKind: z.enum(['always', 'role', 'schedule']).optional().default('always'),
    activationValue: z.record(z.unknown()).optional().default({}),
  })
  .strict();
export type CreateStandaloneInput = z.infer<typeof createStandaloneSchema>;

/**
 * Phase 8a — create a brand-new standalone form from a natural-language
 * description via the LLM. `name`/`slug` are optional overrides; the AI
 * suggests them when absent.
 */
export const createFromDescriptionSchema = z
  .object({
    description: z.string().min(1).max(2000),
    name: z.string().min(1).max(200).optional(),
    slug: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[a-z][a-z0-9-]*$/)
      .optional(),
    portalVisible: z.boolean().optional().default(false),
    anonymousAllowed: z.boolean().optional().default(false),
  })
  .strict();
export type CreateFromDescriptionInput = z.infer<typeof createFromDescriptionSchema>;

export const addPlacementSchema = z
  .object({
    kind: z.enum(PLACEMENT_KINDS),
    target: z.string().min(1).max(200),
    config: z.record(z.unknown()).optional().default({}),
  })
  .strict();
export type AddPlacementInput = z.infer<typeof addPlacementSchema>;

export const issueTokenSchema = z
  .object({
    recipient: z.string().email().optional(),
    /** Default 7 days. */
    expiresInMinutes: z.number().int().min(1).max(60 * 24 * 30).optional().default(7 * 24 * 60),
  })
  .strict();
export type IssueTokenInput = z.infer<typeof issueTokenSchema>;

export const submitStandaloneSchema = z
  .object({
    values: z.record(z.string(), z.unknown()),
  })
  .strict();
export type SubmitStandaloneInput = z.infer<typeof submitStandaloneSchema>;
