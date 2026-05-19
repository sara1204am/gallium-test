// Zod schemas for /api/admin/standalone-forms and the public submit endpoint.
import { z } from 'zod';

const PLACEMENT_KINDS = ['inline', 'modal-button', 'sidebar-panel', 'widget', 'dedicated-page'] as const;

export const createStandaloneSchema = z
  .object({
    /** Plain-language description; AI converts it into a form schema. */
    description: z.string().min(10).max(4000),
    portalVisible: z.boolean().optional().default(false),
    anonymousAllowed: z.boolean().optional().default(false),
    /** When set, override the AI's suggested role. */
    alertTargetRole: z.string().max(100).optional(),
    activationKind: z.enum(['always', 'role', 'schedule']).optional().default('always'),
    activationValue: z.record(z.unknown()).optional().default({}),
  })
  .strict();
export type CreateStandaloneInput = z.infer<typeof createStandaloneSchema>;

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
    values: z.record(z.unknown()),
  })
  .strict();
export type SubmitStandaloneInput = z.infer<typeof submitStandaloneSchema>;
